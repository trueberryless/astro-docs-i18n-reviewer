import { afterEach, describe, expect, test, vi } from "vitest";

import { reviewTranslationFile, runTranslationReview } from "../../libs/review";
import { LANGUAGES } from "../../rules";

const ruleset = LANGUAGES.get("de");

describe("runTranslationReview", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("loads a few files at a time and keeps their order", async () => {
    const paths = Array.from(
      { length: 10 },
      (_, index) => `src/content/docs/de/page-${index}.md`
    );
    let pendingRequests = 0;
    let maxPendingRequests = 0;

    vi.stubGlobal("fetch", async (url: string) => {
      const { pathname } = new URL(url);

      if (pathname.endsWith("/pulls/1")) {
        return Response.json({
          base: { sha: "base" },
          head: { sha: "head" },
          user: { login: "astronaut" },
        });
      }

      if (pathname.endsWith("/pulls/1/files")) {
        return Response.json(
          paths.map((filename) => ({ filename, status: "added" }))
        );
      }

      maxPendingRequests = Math.max(maxPendingRequests, ++pendingRequests);
      // Later files respond first.
      const index = Number(/page-(\d)/.exec(pathname)?.[1]);
      await new Promise((resolve) => setTimeout(resolve, 10 - index));
      pendingRequests--;

      return Response.json({ content: btoa("Hallo") });
    });

    const report = await runTranslationReview({
      githubToken: "test-token",
      prUrlOrNumber: "1",
    });

    expect(report.fileReports.map(({ filename }) => filename)).toEqual(paths);
    expect(maxPendingRequests).toBe(8);
  });
});

describe("reviewTranslationFile", () => {
  test("passes a clean translation", () => {
    if (!ruleset) throw new Error("Missing German ruleset.");

    expect(
      reviewTranslationFile({
        originalContent: "## Hello",
        patch: undefined,
        path: "src/content/docs/de/index.md",
        ruleset,
        siteUrl: "https://docs.astro.build",
        translatedContent: "## Hallo",
      })
    ).toEqual({
      comments: [],
      filename: "src/content/docs/de/index.md",
      guideUrl: ruleset.guideUrl,
      status: "passed",
    });
  });

  test("skips structure checks without an original file", () => {
    if (!ruleset) throw new Error("Missing German ruleset.");

    const report = reviewTranslationFile({
      originalContent: undefined,
      patch: undefined,
      path: "src/content/docs/de/index.md",
      ruleset,
      siteUrl: "https://docs.astro.build",
      translatedContent: "## Hallo\n\nMit Github.",
    });

    expect(report.status).toBe("failed");
    expect(report.comments).toHaveLength(1);
  });
});
