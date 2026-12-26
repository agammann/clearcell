# ClearCell

ClearCell is a simulated parcel-sorting workcell for the QNX Global Hackathon’s Robotics & Medical category. It shows how a latched interlock handles lost sensor messages, an open guard, and a parcel jam. The workcell model uses simulated sensors and motor output.

The native demo shows the QNX 8.0 guest tripping the watchdog, rejecting a restart while latched, and recovering through a reset and a separate start. [Watch the native QNX demo on YouTube (0:50)](https://www.youtube.com/watch?v=oMs2Nhbbwgc).

## Try the browser simulator

**[Run the sorting cell in your browser](https://project-demos.alx21.chatgpt.site/clearcell/)**. Choose **Run fault demo** to watch the conveyor stop, recover and sort three parcels. No QNX installation is needed.

![Heartbeat loss trips the interlock and stops the conveyor while parcels are still on the belt.](docs/heartbeat-trip.jpg)

For offline use, [download the source ZIP](https://github.com/agammann/clearcell/archive/refs/heads/main.zip), extract it and open `web/index.html`. The simulator runs locally with the bundled WebAssembly engine. To try the sequence yourself, use the operator controls.

1. Press **Start** after the sensor stream has held healthy for 500 ms. The parcels move through the diverter and the sorted count increases.
2. Enable **Heartbeat loss**. At 150 ms without a fresh sample, the interlock trips and the conveyor stops. Press **Start** to see the rejection in the event timeline.
3. Clear the fault. After 500 ms of healthy samples, **Reset latch** becomes available. It clears the latch with the conveyor still stopped.
4. Press **Start** separately. The conveyor resumes. The guard and jam controls exercise separate trip conditions.

The browser advances model time in 25 ms steps. Its displayed times are simulated. The QNX demo uses the target’s monotonic clock.

## QNX 8.0 target

ClearCell was built with the licensed QNX SDP 8.0 compiler (`qcc -Vgcc_ntox86_64`) and ran successfully in an x86-64 QNX 8.0.0 guest under QEMU 11.1.0 with TCG software emulation. The guest console showed a watchdog pulse trip, a rejected restart while latched, a successful reset with the motor still off, and a separate restart. It also confirmed the guard-open and jam trips before ending with `CLEARCELL DEMO PASS` and exit status `0`. [Recorded guest trace](native/qnx-8-guest-trace.txt)

Run `make -C native` with the QNX SDP 8.0 environment initialized. Copy `native/clearcell-qnx` to a QNX 8.0 x86-64 guest and run `./clearcell-qnx demo`. The target guide also shows how to build a fresh image and run the demo from its serial console. [QNX build and guest instructions](native/README.md)

```mermaid
flowchart LR
  Sensor[Sensor and command process] -->|MsgSend| Supervisor[QNX supervisor receive loop]
  Timer[CLOCK_MONOTONIC timer] -->|20 ms kernel pulses| Supervisor
  Supervisor -->|Validity checks and server time| Core[C interlock state machine]
  Core --> Output[Simulated motor enable]
  Supervisor -->|MsgReply| Sensor
```

The supervisor receives typed messages and independent timer pulses on one native channel. While the sensor process is silent, timer pulses let the supervisor observe the expired heartbeat and latch the stop. Sequence checks reject duplicate and out-of-order samples. A late sample cannot erase a missed deadline. The browser compiles the same `core/clearcell.c` into WebAssembly, with JavaScript providing simulated sensor samples and drawing the workcell. [QNX timer pulse example](https://qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.getting_started/topic/examples_time1.c.html)

## Build and verify the host model

Run the checked-in WebAssembly tests with Node.js 20+.

```sh
node --test core/test_clearcell.mjs
```

With Playwright and Chromium installed, run `node --test web/test_browser.mjs` to check the controls, fault recovery and live announcements. These tests open the local HTML file directly.

The native C core can also be tested with a C11 compiler on Linux.

```sh
test_dir=$(mktemp -d)
cc -std=c11 -Wall -Wextra -Wpedantic -Werror core/clearcell.c core/test_clearcell.c -o "$test_dir/clearcell-test"
"$test_dir/clearcell-test"
```

To rebuild the browser engine, use Clang and a matching WebAssembly-capable LLD, then regenerate its browser wrapper. Pass an output path to `build-web.mjs` to create a self-contained HTML file.

```sh
sh core/build-wasm.sh
node build-web.mjs ClearCell.html
```

Verification covers the Linux C core, WebAssembly browser workflow, and the two-process demo in QNX 8.0.0 under QEMU.

[MIT license](LICENSE)
