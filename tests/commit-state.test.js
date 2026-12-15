import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { commitState } from "../tools/commit-state.js";

const token = "test-token-1234";
const message = "State after run 7 of 0123456";

function runGit(directory, gitArguments) {
    const testIdentity = ["-c", "user.name=test", "-c", "user.email=test@example.com", "-c", "core.autocrlf=false"];
    return execFileSync("git", [...testIdentity, ...gitArguments], { cwd: directory, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

async function startStateRemote(stateText) {
    const workDirectory = await mkdtemp(join(tmpdir(), "pltdi-feeds-"));
    const remoteDirectory = join(workDirectory, "remote.git");
    const seedDirectory = join(workDirectory, "seed");
    const cloneDirectory = join(workDirectory, "state-branch");
    runGit(workDirectory, ["init", "--quiet", "--bare", remoteDirectory]);
    runGit(workDirectory, ["init", "--quiet", "--initial-branch=state", seedDirectory]);
    if (stateText === null) {
        runGit(seedDirectory, ["commit", "--quiet", "--allow-empty", "--message", "Start the state branch"]);
    } else {
        await writeFile(join(seedDirectory, "state.json"), stateText, "utf8");
        runGit(seedDirectory, ["add", "state.json"]);
        runGit(seedDirectory, ["commit", "--quiet", "--message", "State after run 6 of 6543210"]);
    }
    runGit(seedDirectory, ["push", "--quiet", remoteDirectory, "state"]);
    runGit(workDirectory, ["clone", "--quiet", "--depth", "1", "--branch", "state", `file://${remoteDirectory}`, cloneDirectory]);
    return { workDirectory, remoteDirectory, cloneDirectory };
}

function remoteLog(remoteDirectory) {
    return runGit(remoteDirectory, ["log", "--format=%an %s", "state"]).split("\n");
}

test("an unchanged state file makes no commit", async () => {
    const { workDirectory, remoteDirectory, cloneDirectory } = await startStateRemote("{\"feeds\":{}}\n");
    try {
        await writeFile(join(cloneDirectory, "state.json"), "{\"feeds\":{}}\n", "utf8");

        const result = commitState({ directory: cloneDirectory, remoteUrl: remoteDirectory, token, message });

        assert.equal(result, "unchanged");
        assert.deepEqual(remoteLog(remoteDirectory), ["test State after run 6 of 6543210"]);
    } finally {
        await rm(workDirectory, { recursive: true, force: true });
    }
});

test("a new state file on an empty state branch is committed and pushed", async () => {
    const { workDirectory, remoteDirectory, cloneDirectory } = await startStateRemote(null);
    try {
        await writeFile(join(cloneDirectory, "state.json"), "{\"feeds\":{}}\n", "utf8");

        const result = commitState({ directory: cloneDirectory, remoteUrl: remoteDirectory, token, message });

        assert.equal(result, "committed");
        assert.deepEqual(remoteLog(remoteDirectory), [`github-actions[bot] ${message}`, "test Start the state branch"]);
        assert.equal(runGit(remoteDirectory, ["show", "state:state.json"]), "{\"feeds\":{}}");
    } finally {
        await rm(workDirectory, { recursive: true, force: true });
    }
});

test("a changed state file is committed and pushed to the state branch", async () => {
    const { workDirectory, remoteDirectory, cloneDirectory } = await startStateRemote("{\"feeds\":{}}\n");
    try {
        await writeFile(join(cloneDirectory, "state.json"), "{\"feeds\":{\"a\":{}}}\n", "utf8");

        const result = commitState({ directory: cloneDirectory, remoteUrl: remoteDirectory, token, message });

        assert.equal(result, "committed");
        assert.deepEqual(remoteLog(remoteDirectory), [`github-actions[bot] ${message}`, "test State after run 6 of 6543210"]);
    } finally {
        await rm(workDirectory, { recursive: true, force: true });
    }
});

test("a failed push stops with an error that does not show the token", async () => {
    const { workDirectory, cloneDirectory } = await startStateRemote("{\"feeds\":{}}\n");
    try {
        await writeFile(join(cloneDirectory, "state.json"), "{\"feeds\":{\"a\":{}}}\n", "utf8");
        const missingRemote = join(workDirectory, "no-such-remote.git");

        let pushError = undefined;
        try {
            commitState({ directory: cloneDirectory, remoteUrl: missingRemote, token, message });
        } catch (error) {
            pushError = error;
        }

        assert.ok(pushError !== undefined, "the failed push gave no error");
        const errorText = `${pushError.message}\n${pushError.stderr ?? ""}\n${pushError.stdout ?? ""}`;
        const authorization = Buffer.from(`x-access-token:${token}`).toString("base64");
        assert.ok(!errorText.includes(token), "the error shows the token");
        assert.ok(!errorText.includes(authorization), "the error shows the authorization header");
    } finally {
        await rm(workDirectory, { recursive: true, force: true });
    }
});
