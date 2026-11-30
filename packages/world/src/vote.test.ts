import { describe, expect, it } from "vitest";
import { VOTE_MS, callVote, castVote, voteResult } from "./vote";

const NOW = 1_000;
const start = (by = "ann") => callVote("abandon", by, NOW);

describe("a vote on a map", () => {
  it("is carried at once by the only one there", () => {
    expect(voteResult(start(), ["ann"], NOW)).toBe("passed");
  });

  it("needs more than half of those there: two of three, but not one of two", () => {
    const three = ["ann", "bo", "cy"];
    expect(voteResult(start(), three, NOW)).toBe("open");
    expect(voteResult(castVote(start(), "bo", true), three, NOW)).toBe("passed");
    // Half is not a majority: with two there, the other must agree as well.
    expect(voteResult(start(), ["ann", "bo"], NOW)).toBe("open");
    expect(voteResult(castVote(start(), "bo", true), ["ann", "bo"], NOW)).toBe("passed");
  });

  it("fails once a majority can no longer be made, or the time runs out", () => {
    const three = ["ann", "bo", "cy"];
    expect(voteResult(castVote(start(), "bo", false), three, NOW)).toBe("open");
    expect(voteResult(castVote(castVote(start(), "bo", false), "cy", false), three, NOW)).toBe("failed");
    expect(voteResult(castVote(start(), "bo", false), ["ann", "bo"], NOW)).toBe("failed");
    expect(voteResult(start(), three, NOW + VOTE_MS - 1)).toBe("open");
    expect(voteResult(start(), three, NOW + VOTE_MS)).toBe("failed");
  });

  it("lets an answer be changed, and counts only those still there", () => {
    const three = ["ann", "bo", "cy"];
    const changed = castVote(castVote(start(), "bo", false), "bo", true);
    expect(changed.no).toEqual([]);
    expect(voteResult(changed, three, NOW)).toBe("passed");
    // The caller and a yes from someone who left no longer count: bo alone is left of two, and has not answered.
    expect(voteResult(start("ann"), ["bo", "cy"], NOW)).toBe("open");
    expect(voteResult(start(), [], NOW)).toBe("failed");
  });
});
