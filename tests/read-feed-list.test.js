import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { readFeedList } from "../build/read-feed-list.js";

function feedListPath(fileName) {
    return fileURLToPath(new URL(`fixtures/feed-lists/${fileName}`, import.meta.url));
}

test("feeds json with a missing url is an error with the name of the feed", async () => {
    await assert.rejects(readFeedList(feedListPath("feeds-missing-url.json")), (error) => {
        assert.match(error.message, /"Rust blog"/);
        assert.match(error.message, /\burl\b/);
        return true;
    });
});

test("a feed url in feeds json that is not http or https is an error with the name of the feed", async () => {
    await assert.rejects(readFeedList(feedListPath("feeds-not-http-url.json")), (error) => {
        assert.match(error.message, /"Rust blog"/);
        assert.match(error.message, /not an http or https address/);
        return true;
    });
});

test("two feeds with the same url in feeds json is an error with the names of both feeds", async () => {
    await assert.rejects(readFeedList(feedListPath("feeds-duplicate-url.json")), (error) => {
        assert.match(error.message, /"Swift\.org"/);
        assert.match(error.message, /"Swift blog"/);
        assert.doesNotMatch(error.message, /"Rust blog"/);
        return true;
    });
});
