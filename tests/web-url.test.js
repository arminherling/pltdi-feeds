import { test } from "node:test";
import assert from "node:assert/strict";
import { canonicalLink } from "../build/web-url.js";

function assertSameCanonicalLink(links) {
    for (const link of links) {
        assert.equal(canonicalLink(link), canonicalLink(links[0]), link);
    }
}

test("links that differ only in scheme, host case, a leading www or a default port have the same canonical link", () => {
    assertSameCanonicalLink([
        "https://example.com/feed",
        "http://example.com/feed",
        "https://www.example.com/feed",
        "https://EXAMPLE.com/feed",
        "https://example.com:443/feed",
        "http://example.com:80/feed",
        "https://example.com./feed",
    ]);
    assert.equal(canonicalLink("https://www.Example.com:443/Blog/Feed"), "example.com/Blog/Feed");
    assert.equal(canonicalLink("https://example.com:8443/feed"), "example.com:8443/feed");
});

test("a trailing slash and a fragment do not make two links different", () => {
    assertSameCanonicalLink([
        "https://example.com/feed",
        "https://example.com/feed/",
        "https://example.com/feed#latest",
        "https://example.com/feed/#top",
    ]);
    assert.equal(canonicalLink("https://example.com/"), "example.com");
});

test("a different query string keeps two links apart", () => {
    assert.equal(canonicalLink("https://example.com/feed?format=rss"), "example.com/feed?format=rss");
    assert.notEqual(canonicalLink("https://example.com/feed?format=rss"), canonicalLink("https://example.com/feed?format=atom"));
});
