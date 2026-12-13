import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export async function readStateFile(statePath) {
    let text = "";
    try {
        text = await readFile(statePath, "utf8");
    } catch (error) {
        if (error.code === "ENOENT") {
            return {};
        }
        throw error;
    }
    try {
        return JSON.parse(text).feeds;
    } catch (error) {
        throw new Error(`the previous state is not valid: ${statePath}: ${error.message}`);
    }
}

export async function writeStateFile(statePath, feedStates) {
    await mkdir(dirname(statePath), { recursive: true });
    await writeFile(statePath, `${JSON.stringify({ feeds: feedStates }, null, 2)}\n`, "utf8");
}
