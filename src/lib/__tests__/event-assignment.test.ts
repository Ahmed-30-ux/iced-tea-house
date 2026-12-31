import { describe, it, expect } from "vitest";
import { pickEventDay, PKT_DATE_KEY, type AssignableEventDay } from "@/lib/event-assignment";

const event = { name: "Winter Fest", startedAt: new Date("2026-01-05T06:00:00Z") };

function day(id: string, name: string, date: string, closedAt: Date | null = null): AssignableEventDay {
  return { id, name, date: new Date(`${date}T12:00:00Z`), closedAt, event };
}

describe("automatic event day assignment", () => {
  it("uses the PKT date, not UTC date", () => {
    const days = [day("d5", "Day 1", "2026-01-05")];
    // 2026-01-04T19:00:00Z is 2026-01-05 00:00 PKT
    expect(PKT_DATE_KEY(new Date("2026-01-04T19:00:00Z"))).toBe("2026-01-05");
    expect(pickEventDay(days, new Date("2026-01-04T19:00:00Z")).dayId).toBe("d5");
  });

  it("automatically assigns each configured event date without a manual choice", () => {
    const d5 = day("d5", "Day 1", "2026-01-05");
    const d6 = day("d6", "Day 2", "2026-01-06");
    const d7 = day("d7", "Day 3", "2026-01-07");
    expect(pickEventDay([d5, d6, d7], new Date("2026-01-05T09:00:00+05:00")).dayId).toBe("d5");
    // Owner closes each day before the next day starts
    const closed5 = day("d5", "Day 1", "2026-01-05", new Date("2026-01-05T23:59:00+05:00"));
    expect(pickEventDay([closed5, d6, d7], new Date("2026-01-06T09:00:00+05:00")).dayId).toBe("d6");
    const closed6 = day("d6", "Day 2", "2026-01-06", new Date("2026-01-06T23:59:00+05:00"));
    expect(pickEventDay([closed5, closed6, d7], new Date("2026-01-07T09:00:00+05:00")).dayId).toBe("d7");
    expect(pickEventDay([closed5, closed6, day("d7", "Day 3", "2026-01-07", new Date("2026-01-07T23:59:00+05:00"))], new Date("2026-01-08T09:00:00+05:00")).dayId).toBeNull();
  });

  it("keeps post-midnight orders on the previous day number until that day is closed", () => {
    const days = [day("d5", "Day 1", "2026-01-05"), day("d6", "Day 2", "2026-01-06")];
    const afterMidnight = new Date("2026-01-06T00:30:00+05:00");
    expect(pickEventDay(days, afterMidnight).dayId).toBe("d5");

    const closedDays = [day("d5", "Day 1", "2026-01-05", new Date("2026-01-06T00:15:00+05:00")), day("d6", "Day 2", "2026-01-06")];
    expect(pickEventDay(closedDays, afterMidnight).dayId).toBe("d6");
  });

  it("does not assign orders to a closed day or a future day", () => {
    const days = [day("d6", "Day 2", "2026-01-06", new Date("2026-01-06T20:00:00+05:00")), day("d7", "Day 3", "2026-01-07")];
    const result = pickEventDay(days, new Date("2026-01-06T21:00:00+05:00"));
    expect(result.dayId).toBeNull();
    expect(result.closedDay).toEqual({ eventName: "Winter Fest", dayName: "Day 2" });
  });

  it("prefers the most recently started event when days overlap", () => {
    const newerEvent = { name: "Spring Fest", startedAt: new Date("2026-01-05T07:00:00Z") };
    const days: AssignableEventDay[] = [
      day("old", "Day 1", "2026-01-05"),
      { ...day("new", "Kickoff", "2026-01-05"), event: newerEvent },
    ];
    expect(pickEventDay(days, new Date("2026-01-05T10:00:00+05:00")).dayId).toBe("new");
  });
});
