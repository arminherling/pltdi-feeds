import { parseArgs } from "node:util";
import { writeSitePages } from "./write-site-pages.js";

const { values: options } = parseArgs({
    options: {
        output: { type: "string" },
    },
});

if (options.output === undefined) {
    console.error("usage: node build/build-site.js --output <folder>");
    process.exit(2);
}

const builtAt = new Date();

await writeSitePages({ entries: [], builtAt, outputDirectory: options.output });
console.log(`wrote the site to ${options.output} at ${builtAt.toISOString()}`);
