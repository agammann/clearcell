#include "clearcell.h"

#include <assert.h>
#include <stdio.h>

enum { SAFE = CC_GUARD_CLOSED | CC_JAM_CLEAR };

static void start_cell(CCState *controller)
{
    cc_init(controller);
    assert(controller->state == CC_STOPPED);
    assert(controller->health == CC_WAITING && controller->age_ms == UINT32_MAX);
    cc_step(controller, 0, 0, 0, CC_START);
    assert(controller->command_result == CC_REJECTED);

    for (uint32_t sample = 1; sample <= 5; ++sample) {
        cc_step(controller, (sample - 1) * 100, sample, SAFE, CC_NONE);
        assert(!controller->can_start && !controller->motor_enabled);
    }
    cc_step(controller, 500, 6, SAFE, CC_START);
    assert(controller->state == CC_RUNNING && controller->command_result == CC_ACCEPTED);
    assert(controller->motor_enabled && controller->healthy_ms == CC_DWELL_MS);
}

static void test_watchdog_and_recovery(void)
{
    CCState controller;
    start_cell(&controller);
    cc_step(&controller, 649, 5, 0, CC_NONE);
    assert(controller.age_ms == 149 && controller.motor_enabled);

    cc_step(&controller, 650, 7, SAFE, CC_START);
    assert(controller.age_ms == 0 && controller.health == CC_OK);
    assert(controller.state == CC_TRIPPED && controller.trip_reason == CC_WATCHDOG);
    assert(controller.command_result == CC_REJECTED && !controller.motor_enabled);
    assert(!controller.can_start && !controller.can_reset);

    cc_step(&controller, 700, 7, SAFE, CC_RESET);
    assert(controller.command_result == CC_REJECTED);
    assert(controller.age_ms == 50);
    for (uint32_t sample = 8; sample <= 12; ++sample) {
        cc_step(&controller, 650 + (sample - 7) * 100, sample, SAFE, CC_NONE);
        assert(controller.state == CC_TRIPPED && !controller.motor_enabled);
    }
    assert(controller.can_reset && !controller.can_start);
    cc_step(&controller, 1151, 0, 0, CC_RESET);
    assert(controller.state == CC_STOPPED && controller.command_result == CC_ACCEPTED);
    assert(controller.can_start && !controller.motor_enabled && controller.trip_reason == CC_OK);
    cc_step(&controller, 1152, 0, 0, CC_START);
    assert(controller.state == CC_RUNNING && controller.motor_enabled);
}

static void test_guard_and_jam(void)
{
    CCState controller;
    start_cell(&controller);
    cc_step(&controller, 510, 7, CC_JAM_CLEAR, CC_STOP);
    assert(controller.state == CC_TRIPPED && controller.trip_reason == CC_GUARD);
    assert(!controller.motor_enabled && controller.command_result == CC_ACCEPTED);
    cc_step(&controller, 520, 8, CC_GUARD_CLOSED, CC_RESET);
    assert(controller.health == CC_JAM && controller.trip_reason == CC_GUARD);
    assert(controller.command_result == CC_REJECTED && !controller.can_reset);

    start_cell(&controller);
    cc_step(&controller, 510, 7, CC_GUARD_CLOSED, CC_NONE);
    assert(controller.state == CC_TRIPPED && controller.trip_reason == CC_JAM);
    assert(!controller.motor_enabled);
}

static void test_continuous_dwell_and_manual_stop(void)
{
    CCState controller;
    cc_init(&controller);
    cc_step(&controller, 0, 1, SAFE, CC_NONE);
    cc_step(&controller, 100, 2, SAFE, CC_NONE);
    cc_step(&controller, 250, 3, SAFE, CC_NONE);
    assert(controller.healthy_ms == 0);
    for (uint32_t sample = 4; sample <= 7; ++sample) {
        cc_step(&controller, 250 + (sample - 3) * 100, sample, SAFE, CC_NONE);
    }
    cc_step(&controller, 750, 8, SAFE, CC_START);
    assert(controller.command_result == CC_ACCEPTED && controller.motor_enabled);
    cc_step(&controller, 751, 0, 0, CC_STOP);
    assert(controller.state == CC_STOPPED && !controller.motor_enabled);
    cc_step(&controller, 752, 0, 0, CC_NONE);
    assert(controller.state == CC_STOPPED && controller.command_result == CC_RESULT_NONE);
}

static void test_clock_and_sequence_wrap(void)
{
    CCState controller;
    cc_init(&controller);
    uint32_t base = UINT32_MAX - 300;
    cc_step(&controller, base, UINT32_MAX - 2, SAFE, CC_NONE);
    cc_step(&controller, base + 100, UINT32_MAX - 1, SAFE, CC_NONE);
    cc_step(&controller, base + 200, UINT32_MAX, SAFE, CC_NONE);
    cc_step(&controller, base + 300, 1, SAFE, CC_NONE);
    cc_step(&controller, base + 400, 2, SAFE, CC_NONE);
    cc_step(&controller, base + 500, 3, SAFE, CC_START);
    assert(controller.motor_enabled && controller.command_result == CC_ACCEPTED);
    cc_step(&controller, base + 649, UINT32_MAX, 0, CC_NONE);
    assert(controller.motor_enabled && controller.age_ms == 149);
    cc_step(&controller, base + 650, 0, 0, CC_NONE);
    assert(controller.state == CC_TRIPPED && controller.trip_reason == CC_WATCHDOG);
}

int main(void)
{
    test_watchdog_and_recovery();
    test_guard_and_jam();
    test_continuous_dwell_and_manual_stop();
    test_clock_and_sequence_wrap();
    puts("Four native C interlock tests passed.");
    return 0;
}
