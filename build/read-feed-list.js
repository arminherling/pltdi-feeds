import { readFile } from "node:fs/promises";

export async function readFeedList(path) {
    const text = await readFile(path, "utf8");
    let feeds;
    try {
        feeds = JSON.parse(text);
    } catch (error) {
        throw new Error(`${path} is not valid JSON: ${error.message}`);
    }
    if (!Array.isArray(feeds) || feeds.length === 0) {
        throw new Error(`${path} has no feeds, it must be an JSON array of { "name", "url" }`);
    }
    return feeds;
}
