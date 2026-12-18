import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("node-cron", () => ({ default: { schedule: vi.fn() } }));
vi.mock("../buried/send-dms", () => ({ runBuriedDripTick: vi.fn() }));

import cron from "node-cron";
import { runBuriedDripTick } from "../buried/send-dms";
import { buriedDripCronTick, startBuriedDripScheduler } from "./scheduler";

const db = {} as never;

beforeEach(() => vi.clearAllMocks());

describe("startBuriedDripScheduler", () => {
  test("ticks every minute on UK time", async () => {
    startBuriedDripScheduler(db);
    expect(cron.schedule).toHaveBeenCalledExactlyOnceWith("* * * * *", expect.any(Function), {
      timezone: "Europe/London",
    });
    const callback = vi.mocked(cron.schedule).mock.calls[0]![1] as () => Promise<void>;
    await callback();
    expect(runBuriedDripTick).toHaveBeenCalledExactlyOnceWith(db);
  });

  test("a failing tick never throws into node-cron", async () => {
    vi.mocked(runBuriedDripTick).mockRejectedValueOnce(new Error("db down"));
    await expect(buriedDripCronTick(db)).resolves.toBeUndefined();
  });
});
