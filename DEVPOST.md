# ClearCell · Devpost draft

**Category** — Robotics & Medical

**Pitch** — A simulated parcel-sorting workcell that stops on a missed heartbeat, an open guard, or a jam. Recovering the sensor stream leaves motion stopped until an operator resets the latch and starts the cell.

## Project story

A sensor can come back online while the cause of a workcell stoppage is still being inspected. ClearCell models an interlock that treats sensor recovery, latch reset, and restarting motion as separate events. The parcel model makes those decisions visible. Parcels stop in place on a fault, the console records rejected commands, and the operator can inspect the recovery window before requesting a reset.

The native design uses a QNX supervisor process with a `ChannelCreate()` channel. A separate process sends sensor frames and commands with native message passing. The supervisor's `CLOCK_MONOTONIC` timer delivers pulses through a side channel, including while the sensor process sends nothing. The supervisor feeds both messages and timer ticks into one C interlock, checking the server-observed time before accepting each new sample. The demo asserts that a watchdog pulse latched the stop, that a premature reset is rejected, that an accepted reset leaves the simulated motor off, and that a separate start is required.

The browser simulator uses the same C state machine compiled to WebAssembly. It shows the watchdog, the held latch, the 500 ms healthy recovery window, and the restart sequence using generated parcel data. Host tests cover timing boundaries, repeated messages, clock wraparound, and interlock transitions.

We built ClearCell with licensed QNX SDP 8.0 and ran both processes under QNX 8.0.0 on an x86-64 QEMU 11.1.0 guest. The serial recording captures the QNX guest identity, both process IDs, the watchdog pulse trip, the rejected Start and early Reset, the accepted Reset with the motor off, the separate Start, and the guard and jam trips. The guest printed `CLEARCELL DEMO PASS` and returned exit status `0`. [Recorded guest trace](native/qnx-8-guest-trace.txt)

## QNX source and build

`native/clearcell-qnx.c` implements the two-process QNX demo and its pulse-driven supervisor. `core/clearcell.c` implements the shared controller. The target guide documents QNX SDP 8.0, `qcc -Vgcc_ntox86_64`, and the workflow for building and booting a QNX x86-64 QEMU guest. [QNX build and guest instructions](native/README.md)
