// commits state.json in the clone of the state branch and pushes it, if the file changed
// node tools/commit-state.js --directory <clone of the state branch>
// reads GITHUB_TOKEN, GITHUB_REPOSITORY, GITHUB_RUN_NUMBER and GITHUB_SHA

import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";

const botName = "github-actions[bot]";
const botEmail = "41898282+github-actions[bot]@users.noreply.github.com";

function runGit(directory, gitArguments, environment = process.env) {
    return execFileSync("git", gitArguments, { cwd: directory, encoding: "utf8", env: environment, stdio: ["ignore", "pipe", "pipe"] });
}

function hasStagedChange(directory) {
    try {
        runGit(directory, ["diff", "--cached", "--quiet"]);
        return false;
    } catch (error) {
        if (error.status === 1) {
            return true;
        }
        throw error;
    }
}

function pushEnvironment(token) {
    const authorization = Buffer.from(`x-access-token:${token}`).toString("base64");
    return {
        ...process.env,
        GIT_CONFIG_COUNT: "1",
        GIT_CONFIG_KEY_0: "http.extraheader",
        GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${authorization}`,
    };
}

export function commitState({ directory, remoteUrl, token, message }) {
    runGit(directory, ["add", "state.json"]);
    if (!hasStagedChange(directory)) {
        return "unchanged";
    }
    runGit(directory, ["-c", `user.name=${botName}`, "-c", `user.email=${botEmail}`, "commit", "--quiet", "--message", message]);
    runGit(directory, ["push", "--quiet", remoteUrl, "state"], pushEnvironment(token));
    return "committed";
}

function environmentValue(name) {
    const value = process.env[name];
    if (value === undefined || value === "") {
        console.error(`the environment variable ${name} is not set`);
        process.exit(2);
    }
    return value;
}

function runFromCommandLine() {
    const { values: options } = parseArgs({
        options: {
            directory: { type: "string" },
        },
    });
    if (options.directory === undefined) {
        console.error("usage: node tools/commit-state.js --directory <clone of the state branch>");
        process.exit(2);
    }
    const token = environmentValue("GITHUB_TOKEN");
    const repository = environmentValue("GITHUB_REPOSITORY");
    const runNumber = environmentValue("GITHUB_RUN_NUMBER");
    const commit = environmentValue("GITHUB_SHA");

    try {
        const result = commitState({
            directory: options.directory,
            remoteUrl: `https://github.com/${repository}.git`,
            token,
            message: `State after run ${runNumber} of ${commit.slice(0, 7)}`,
        });
        if (result === "unchanged") {
            console.log("the state did not change");
        } else {
            console.log("committed and pushed the state");
        }
    } catch (error) {
        console.error(error.message);
        process.exit(1);
    }
}

if (import.meta.main) {
    runFromCommandLine();
}
