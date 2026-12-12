import { test } from "node:test";
import assert from "node:assert/strict";
import { renderEntry } from "./entry-markup.js";

const builtAt = new Date("2026-12-09T14:01:12Z");

function plainText(markup) {
    return markup.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

test("an entry has its rank title domain age and preview in this order", () => {
    const markup = renderEntry(
        {
            title: "Announcing Rust 1.100.1",
            link: "https://blog.rust-lang.org/2026/11/27/Rust-1.100.1/",
            published: "2026-11-27T00:00:00Z",
            preview: "The Rust team has published a new point release of Rust, 1.100.1.",
            icon: "icons/blog.rust-lang.org.png",
        },
        3,
        builtAt,
    );

    assert.match(markup, /^<li value="3">/);
    assert.equal(
        plainText(markup),
        "Announcing Rust 1.100.1 (blog.rust-lang.org) 12 d ago The Rust team has published a new point release of Rust, 1.100.1.",
    );
    assert.match(markup, /<p class="entry-preview">The Rust team [^<]*<\/p><\/li>$/);
});

test("an entry without a preview has no preview paragraph in the page", () => {
    const markup = renderEntry(
        {
            title: "Zig 0.16.0 Release Notes",
            link: "https://ziglang.org/download/0.16.0/release-notes.html",
            published: "2026-11-27T00:00:00Z",
            preview: "",
            icon: "",
        },
        1,
        builtAt,
    );

    assert.doesNotMatch(markup, /<p\b/);
});

test("an entry with an icon displays it between the rank and the title", () => {
    const markup = renderEntry(
        {
            title: "Swift 6.4 Released",
            link: "https://www.swift.org/blog/swift-6.4-released/",
            published: "2026-09-15T07:30:00Z",
            preview: "",
            icon: "icons/www.swift.org.ico",
        },
        1,
        builtAt,
    );

    assert.match(markup, /^<li value="1"><div class="entry-line"><span class="entry-heading"><img class="entry-icon" src="icons\/www\.swift\.org\.ico" [^>]*alt=""[^>]*><a href=/);
});

test("the time element of an entry has a title with the full date in UTC", () => {
    const markup = renderEntry(
        { title: "Ruby 4.0.10 Released", link: "https://www.ruby-lang.org/en/news/2026/11/19/ruby-4-0-10-released/", published: "2026-11-19T09:30:00Z", preview: "", icon: "" },
        1,
        builtAt,
    );

    assert.match(markup, /<time class="entry-age" datetime="2026-11-19T09:30:00Z" title="2026-11-19 09:30 UTC">20 d ago<\/time>/);
});
