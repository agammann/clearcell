import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

async function newController() {
    const bytes = await readFile(new URL("./clearcell.wasm", import.meta.url));
    const { instance } = await WebAssembly.instantiate(bytes);
    instance.exports.cc_reset();
    return instance.exports;
}

test("WebAssembly exposes the same heartbeat, trip, dwell and restart sequence", async () => {
    const engine = await newController();
    assert.equal(engine.cc_state(), 0);
    assert.equal(engine.cc_health(), 1);
    assert.equal(engine.cc_age_ms() >>> 0, 0xFFFFFFFF);

    for (let index = 0; index <= 5; index += 1) {
        engine.cc_update(index * 100, index + 1, 3, 0);
    }
    assert.equal(engine.cc_can_start(), 1);
    engine.cc_update(500, 0, 0, 1);
    assert.equal(engine.cc_motor_enabled(), 1);
    assert.equal(engine.cc_command_result(), 1);

    engine.cc_update(649, 6, 0, 0);
    assert.equal(engine.cc_motor_enabled(), 1);
    engine.cc_update(650, 7, 3, 3);
    assert.equal(engine.cc_can_reset(), 0);
    assert.equal(engine.cc_state(), 2);
    assert.equal(engine.cc_health(), 0);
    assert.equal(engine.cc_trip_reason(), 2);
    assert.equal(engine.cc_command_result(), 2);
    assert.equal(engine.cc_motor_enabled(), 0);

    for (let index = 1; index <= 5; index += 1) {
        engine.cc_update(650 + index * 100, 7 + index, 3, 0);
    }
    assert.equal(engine.cc_can_reset(), 1);
    assert.equal(engine.cc_healthy_ms(), 500);
    engine.cc_update(1151, 0, 0, 3);
    assert.equal(engine.cc_command_result(), 1);
    assert.equal(engine.cc_can_reset(), 0);
    assert.equal(engine.cc_state(), 0);
    assert.equal(engine.cc_motor_enabled(), 0);
    assert.equal(engine.cc_can_start(), 1);
    engine.cc_update(1152, 0, 0, 1);
    assert.equal(engine.cc_command_result(), 1);
    assert.equal(engine.cc_state(), 1);
    assert.equal(engine.cc_motor_enabled(), 1);
});

test("motor output requires the running state with fresh, healthy inputs", async () => {
    const engine = await newController();
    let now = 0;
    let seq = 0;
    let seed = 415;
    for (let frame = 0; frame < 4000; frame += 1) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        now += (seed >>> 16) % 40;
        const flags = (seed >>> 6) % 10 === 0 ? (seed >>> 4) % 3 : 3;
        const sample = (seed >>> 8) % 6 === 0 ? 0 : ++seq;
        const command = (seed >>> 12) % 3 === 0 ? (seed >>> 14) % 4 : 0;
        engine.cc_update(now, sample, flags, command);
        assert.equal(engine.cc_motor_enabled(), Number(engine.cc_state() === 1 && engine.cc_health() === 0));
        if (engine.cc_motor_enabled()) assert.ok(engine.cc_age_ms() < 150);
        if (engine.cc_state() === 2) assert.ok(engine.cc_trip_reason() >= 2);
    }
});
