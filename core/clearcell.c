#include "clearcell.h"

void cc_init(CCState *controller)
{
    *controller = (CCState) {
        .health = CC_WAITING,
        .age_ms = UINT32_MAX,
    };
}

static int newer_sequence(uint32_t seq, uint32_t previous)
{
    uint32_t delta = seq - previous;
    return seq != 0 && (previous == 0 || (delta != 0 && delta < UINT32_C(0x80000000)));
}

static uint32_t current_health(const CCState *controller)
{
    if (controller->last_sequence == 0) {
        return CC_WAITING;
    }
    if (controller->age_ms >= CC_WATCHDOG_MS) {
        return CC_WATCHDOG;
    }
    if (!(controller->last_sensor_flags & CC_GUARD_CLOSED)) {
        return CC_GUARD;
    }
    if (!(controller->last_sensor_flags & CC_JAM_CLEAR)) {
        return CC_JAM;
    }
    return CC_OK;
}

static void trip(CCState *controller, uint32_t reason)
{
    controller->state = CC_TRIPPED;
    controller->trip_reason = reason;
}

static void apply_command(CCState *controller, uint32_t cmd, int stable)
{
    controller->command_result = CC_REJECTED;
    switch (cmd) {
    case CC_NONE:
        controller->command_result = CC_RESULT_NONE;
        break;
    case CC_STOP:
        if (controller->state == CC_RUNNING) {
            controller->state = CC_STOPPED;
        }
        controller->command_result = CC_ACCEPTED;
        break;
    case CC_START:
        if (controller->state == CC_STOPPED && stable) {
            controller->state = CC_RUNNING;
            controller->command_result = CC_ACCEPTED;
        }
        break;
    case CC_RESET:
        if (controller->state == CC_TRIPPED && stable) {
            controller->state = CC_STOPPED;
            controller->trip_reason = CC_OK;
            controller->command_result = CC_ACCEPTED;
        }
        break;
    }
}

void cc_step(CCState *controller, uint32_t now_ms, uint32_t seq, uint32_t flags, uint32_t cmd)
{
    uint32_t previous_age = now_ms - controller->last_sensor_ms;
    int expired = controller->last_sequence != 0 && previous_age >= CC_WATCHDOG_MS;
    int remained_healthy = controller->health == CC_OK && !expired;

    /* A late sample must not erase the missed heartbeat before it is latched. */
    if (controller->state == CC_RUNNING && expired) {
        trip(controller, CC_WATCHDOG);
    }
    if (newer_sequence(seq, controller->last_sequence)) {
        controller->last_sequence = seq;
        controller->last_sensor_ms = now_ms;
        controller->last_sensor_flags = flags;
    }

    controller->age_ms = controller->last_sequence == 0
        ? UINT32_MAX : now_ms - controller->last_sensor_ms;
    controller->health = current_health(controller);

    if (controller->health != CC_OK) {
        controller->healthy_ms = 0;
        if (controller->state == CC_RUNNING) {
            trip(controller, controller->health);
        }
    } else if (!remained_healthy) {
        controller->healthy_since_ms = now_ms;
        controller->healthy_ms = 0;
    } else if (controller->healthy_ms < CC_DWELL_MS) {
        uint32_t elapsed = now_ms - controller->healthy_since_ms;
        controller->healthy_ms = elapsed >= CC_DWELL_MS ? CC_DWELL_MS : elapsed;
    }

    int stable = controller->health == CC_OK && controller->healthy_ms == CC_DWELL_MS;
    apply_command(controller, cmd, stable);
    controller->can_start = controller->state == CC_STOPPED && stable;
    controller->can_reset = controller->state == CC_TRIPPED && stable;
    controller->motor_enabled = controller->state == CC_RUNNING && controller->health == CC_OK;
}
