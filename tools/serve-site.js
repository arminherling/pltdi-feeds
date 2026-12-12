import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { parseArgs } from "node:util";

const sitePrefix = "/pltdi-feeds/";

const contentTypes = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".xml": "application/xml; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon",
    ".gif": "image/gif",
    ".jpg": "image/jpeg",
    ".webp": "image/webp",
    ".txt": "text/plain; charset=utf-8",
};

const { values: options } = parseArgs({
    options: {
        directory: { type: "string" },
        port: { type: "string" },
    },
});

if (options.directory === undefined || options.port === undefined) {
    console.error("usage: node tools/serve-site.js --directory <folder> --port <number>");
    process.exit(2);
}

const siteDirectory = resolve(options.directory);
const port = Number(options.port);

function sendNotFound(response) {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("404 Not Found\n");
}

async function sendSiteNotFoundPage(response) {
    let body;
    try {
        body = await readFile(join(siteDirectory, "404.html"));
    } catch (error) {
        if (error.code === "ENOENT") {
            sendNotFound(response);
            return;
        }
        throw error;
    }
    response.writeHead(404, { "Content-Type": contentTypes[".html"] });
    response.end(body);
}

function siteFilePath(requestPath) {
    let relativePath = decodeURIComponent(requestPath.slice(sitePrefix.length));
    if (relativePath === "" || relativePath.endsWith("/")) {
        relativePath += "index.html";
    }
    const filePath = resolve(siteDirectory, relativePath);
    if (!filePath.startsWith(siteDirectory + sep)) {
        return undefined;
    }
    return filePath;
}

async function handleRequest(request, response) {
    const requestPath = new URL(request.url, "http://localhost").pathname;

    if (requestPath === sitePrefix.slice(0, -1)) {
        response.writeHead(301, { Location: sitePrefix });
        response.end();
        return;
    }
    if (!requestPath.startsWith(sitePrefix)) {
        sendNotFound(response);
        return;
    }

    const filePath = siteFilePath(requestPath);
    if (filePath === undefined) {
        await sendSiteNotFoundPage(response);
        return;
    }

    try {
        const fileStatus = await stat(filePath);
        if (fileStatus.isDirectory()) {
            response.writeHead(301, { Location: requestPath + "/" });
            response.end();
            return;
        }
        const body = await readFile(filePath);
        let contentType = contentTypes[extname(filePath).toLowerCase()];
        if (contentType === undefined) {
            contentType = "application/octet-stream";
        }
        response.writeHead(200, { "Content-Type": contentType });
        response.end(body);
    } catch (error) {
        if (error.code === "ENOENT") {
            await sendSiteNotFoundPage(response);
            return;
        }
        throw error;
    }
}

const server = createServer((request, response) => {
    console.log(`${request.method} ${request.url}`);
    handleRequest(request, response).catch((error) => {
        console.error(error);
        response.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
        response.end("500 Internal Server Error\n");
    });
});

server.listen(port, "localhost", () => {
    console.log(`serving ${siteDirectory} at http://localhost:${port}${sitePrefix}`);
});
