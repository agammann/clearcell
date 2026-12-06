# Run ClearCell on QNX 8.0

The demo runs a supervisor and a separate sensor process on a QNX 8.0 x86-64 target. The sensor is simulated, and the motor output is a trace value. It passed in a QNX 8.0.0 x86-64 guest built with `mkqnximage` and booted under QEMU 11.1.0 with TCG software emulation. Build with a licensed **QNX SDP 8.0** host. [Recorded guest trace](qnx-8-guest-trace.txt) · [QNX SDP installation](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.qnxsdp.quickstart/topic/install_host.html)

Initialize the SDK environment with `qnxsdp-env.sh` on Linux or `qnxsdp-env.bat` in Windows Command Prompt. From the project root, run this build.

```sh
make -C native
```

The Makefile uses `qcc -Vgcc_ntox86_64`. If `make` is unavailable, run the same compilation directly. [QNX compiler reference](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.utilities/topic/q/qcc.html)

```sh
qcc -Vgcc_ntox86_64 -std=c11 -D_QNX_SOURCE -Icore -O2 -Wall -Wextra native/clearcell-qnx.c core/clearcell.c -o native/clearcell-qnx
```

Copy `native/clearcell-qnx` to the target and run this command from the directory containing the binary. Use a development account with the public-channel ability required for interprocess channels. [ChannelCreate reference](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.lib_ref/topic/c/channelcreate.html)

```sh
chmod +x clearcell-qnx
./clearcell-qnx demo
```

The demo checks each expected response. Success ends with `CLEARCELL DEMO PASS`. A protocol, timing, or state mismatch exits with a failure status.

| Trace marker | Expected behavior |
| --- | --- |
| `START enables simulated motion` | Valid sensor frames held through the dwell period allow start. |
| `PULSE ... TRIPPED ... latch=watchdog` | The supervisor latches a heartbeat timeout while the sensor sends nothing. |
| `START is rejected while latched` | An operator command cannot bypass the fault. |
| `a single fresh frame cannot reset the latch` | Recovery requires 500 ms of continuously healthy reports. |
| `RESET clears the latch without enabling motion` | The motor remains off until a separate start. |
| `an open guard trips on the sensor message` | Direct sensor faults disable simulated motion on receipt. |
| `a jam also latches a safe stop` | The jam interlock is checked separately from the guard. |

## Boot a fresh guest with the demo included

On a Linux host with QNX SDP 8.0, QEMU x86-64, and `mkqnximage` available, build the binary as above. Starting from the project root, create a separate image directory and add the demo to the generated boot image. [QNX image generator reference](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.utilities/topic/m/mkqnximage.html)

```sh
project_dir=$(pwd -P)
guest_dir=$(mktemp -d)
cd "$guest_dir"
mkqnximage --type=qemu --arch=x86_64 --graphics=no --noprompt
cat > capture-clearcell.sh <<'EOF'
#!/bin/sh
printf 'ClearCell guest: %s\n' "$(uname -srm)"
status=0
/proc/boot/clearcell-qnx demo || status=$?
printf 'CLEARCELL_EXIT=%s\n' "$status"
exit "$status"
EOF
printf '\n[perms=0755] clearcell-qnx=%s/native/clearcell-qnx\n[perms=0755] capture-clearcell.sh=%s/capture-clearcell.sh\n' \
  "$project_dir" "$guest_dir" \
  >> local/snippets/ifs_files.custom
printf '\n%s\n' 'echo CLEARCELL_NATIVE_BEGIN' 'sh /proc/boot/capture-clearcell.sh' \
  >> local/snippets/post_start.custom
mkqnximage --noprompt --build
```

Run from the image directory to watch the boot and demo on the serial console. This configuration uses QEMU software emulation and runs without a guest network interface.

```sh
qemu-system-x86_64 -accel tcg -cpu max -smp 2 -m 1024 -snapshot \
  -drive file=output/disk-qemu.vmdk,format=vmdk,if=ide,id=drv0 \
  -kernel output/ifs.bin \
  -object rng-random,filename=/dev/urandom,id=rng0 -device virtio-rng-pci,rng=rng0 \
  -display none -monitor none -nic none -serial stdio
```

Wait for `CLEARCELL DEMO PASS` and `CLEARCELL_EXIT=0`. To stop the emulator from its serial console, press `Ctrl+A`, then `X`.

## Native IPC design

The supervisor uses `ChannelCreate()`, `ConnectAttach()`, `MsgReceive()` and `MsgReply()`. The same receive loop processes a 20 ms `timer_create(CLOCK_MONOTONIC, ...)` pulse and typed requests from the simulated sensor. The supervisor checks the server-observed time and kernel sender PID, validates packet lengths and version, and invokes the shared C state machine. The client bounds message waits with `TimerTimeout()`. [Message metadata](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.getting_started/topic/s1_msg_msginfo.html) · [Timer pulses](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.lib_ref/topic/t/timer_create.html) · [Message timeouts](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.lib_ref/topic/t/timertimeout.html)
