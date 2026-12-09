import { test } from "node:test";
import assert from "node:assert/strict";
import { absoluteTime, hostname, relativeTime } from "./format.js";

const now = new Date("2026-08-27T12:00:00Z");

function secondsBeforeNow(seconds) {
    return new Date(now.getTime() - seconds * 1000);
}

test("relativeTime describes recent moments", () => {
    assert.equal(relativeTime(now, now), "just now");
    assert.equal(relativeTime(secondsBeforeNow(10), now), "just now");
    assert.equal(relativeTime(secondsBeforeNow(44), now), "just now");
});

test("relativeTime describes minutes, hours, and days", () => {
    assert.equal(relativeTime(secondsBeforeNow(60), now), "1 min ago");
    assert.equal(relativeTime(secondsBeforeNow(5 * 60), now), "5 min ago");
    assert.equal(relativeTime(secondsBeforeNow(59 * 60), now), "59 min ago");
    assert.equal(relativeTime(secondsBeforeNow(60 * 60), now), "1 h ago");
    assert.equal(relativeTime(secondsBeforeNow(5 * 3600), now), "5 h ago");
    assert.equal(relativeTime(secondsBeforeNow(23 * 3600), now), "23 h ago");
    assert.equal(relativeTime(secondsBeforeNow(24 * 3600), now), "1 d ago");
    assert.equal(relativeTime(secondsBeforeNow(6 * 86400), now), "6 d ago");
});

test("relativeTime describes months and years", () => {
    assert.equal(relativeTime(secondsBeforeNow(45 * 86400), now), "1 mo ago");
    assert.equal(relativeTime(secondsBeforeNow(200 * 86400), now), "6 mo ago");
    assert.equal(relativeTime(secondsBeforeNow(400 * 86400), now), "1 y ago");
});

test("relativeTime never prints a negative age", () => {
    const future = new Date(now.getTime() + 3 * 3600 * 1000);
    assert.equal(relativeTime(future, now), "just now");
});

test("relativeTime accepts timestamp strings", () => {
    assert.equal(relativeTime("2026-08-27T09:00:00Z", now), "3 h ago");
});

test("relativeTime returns an empty string for unusable input", () => {
    assert.equal(relativeTime(null, now), "");
    assert.equal(relativeTime(undefined, now), "");
    assert.equal(relativeTime("", now), "");
    assert.equal(relativeTime("not a date", now), "");
});

test("absoluteTime formats a real timestamp and ignores junk", () => {
    assert.notEqual(absoluteTime("2026-08-27T09:00:00Z"), "");
    assert.equal(absoluteTime("nonsense"), "");
    assert.equal(absoluteTime(null), "");
});

test("hostname strips the scheme, path, and www prefix", () => {
    assert.equal(hostname("https://www.example.com/feed/atom.xml"), "example.com");
    assert.equal(hostname("http://blog.example.com"), "blog.example.com");
    assert.equal(hostname("https://example.com:8443/x"), "example.com");
});

test("hostname returns an empty string for unparseable input", () => {
    assert.equal(hostname("not a url"), "");
    assert.equal(hostname(""), "");
});
