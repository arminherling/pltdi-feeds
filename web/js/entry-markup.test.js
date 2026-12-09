import { test } from "node:test";
import assert from "node:assert/strict";
import { renderEntry } from "./entry-markup.js";

const builtAt = new Date("2026-12-09T14:01:12Z");

function plainText(markup) {
    return markup.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
}

test("an entry has its rank title domain and age in this order", () => {
    const markup = renderEntry(
        {
            title: "Announcing Rust 1.100.1",
            link: "https://blog.rust-lang.org/2026/11/27/Rust-1.100.1/",
            published: "2026-11-27T00:00:00Z",
        },
        3,
        builtAt,
    );

    assert.match(markup, /^<li value="3">/);
    assert.equal(plainText(markup), "Announcing Rust 1.100.1 (blog.rust-lang.org) 12 d ago");
});
