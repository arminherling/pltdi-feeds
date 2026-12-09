// downloads a feed and keeps its first N items or entries
// node tools/save-feed-fixture.js --url <feed url> --items <count> --path <file> [--gzip]
// --gzip writes the kept bytes gzip compressed

import { writeFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { parseArgs } from "node:util";
import { Parser } from "htmlparser2";

const { values: options } = parseArgs({
    options: {
        url: { type: "string" },
        items: { type: "string" },
        path: { type: "string" },
        gzip: { type: "boolean" },
    },
});

if (options.url === undefined || options.items === undefined || options.path === undefined) {
    console.error("usage: node tools/save-feed-fixture.js --url <feed url> --items <count> --path <file> [--gzip]");
    process.exit(2);
}

const keptItemCount = Number(options.items);
if (!Number.isInteger(keptItemCount) || keptItemCount < 1) {
    console.error(`--items must be a whole number above 0, not ${options.items}`);
    process.exit(2);
}

function findItemRanges(body) {
    const itemRanges = [];
    let openItemStart = -1;
    const parser = new Parser(
        {
            onopentag(name) {
                if ((name === "item" || name === "entry") && openItemStart === -1) {
                    openItemStart = parser.startIndex;
                }
            },
            onclosetag(name) {
                if ((name === "item" || name === "entry") && openItemStart !== -1) {
                    itemRanges.push({ start: openItemStart, end: parser.endIndex + 1 });
                    openItemStart = -1;
                }
            },
        },
        { xmlMode: true },
    );
    parser.end(body.toString("latin1"));
    return itemRanges;
}

const response = await fetch(options.url);
if (!response.ok) {
    console.error(`${options.url} answered HTTP ${response.status}`);
    process.exit(1);
}
const body = Buffer.from(await response.arrayBuffer());

const itemRanges = findItemRanges(body);
if (itemRanges.length < keptItemCount) {
    console.error(`${options.url} has ${itemRanges.length} items or entries, fewer than ${keptItemCount}`);
    process.exit(1);
}

let fixture = body;
if (itemRanges.length > keptItemCount) {
    const cutStart = itemRanges[keptItemCount - 1].end;
    const cutEnd = itemRanges[itemRanges.length - 1].end;
    fixture = Buffer.concat([body.subarray(0, cutStart), body.subarray(cutEnd)]);
}

if (options.gzip) {
    fixture = gzipSync(fixture);
}

await writeFile(options.path, fixture);
console.log(`wrote ${keptItemCount} of ${itemRanges.length} items, ${fixture.length} bytes, to ${options.path}`);
