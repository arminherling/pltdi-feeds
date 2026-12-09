const secondsPerMinute = 60;
const secondsPerHour = 60 * secondsPerMinute;
const secondsPerDay = 24 * secondsPerHour;
const secondsPerMonth = 30 * secondsPerDay;
const secondsPerYear = 365 * secondsPerDay;

export function toDate(value) {
    if (value instanceof Date) {
        if (Number.isNaN(value.getTime())) {
            return null;
        }
        return value;
    }
    if (typeof value === "number") {
        return new Date(value);
    }
    if (typeof value === "string" && value !== "") {
        const parsedDate = new Date(value);
        if (Number.isNaN(parsedDate.getTime())) {
            return null;
        }
        return parsedDate;
    }
    return null;
}

// "just now", "5 min ago", "3 h ago", "2 d ago", "4 mo ago", "1 y ago"
export function relativeTime(value, now = new Date()) {
    const then = toDate(value);
    if (then === null) {
        return "";
    }

    const seconds = Math.round((now.getTime() - then.getTime()) / 1000);
    if (seconds < 45) {
        return "just now";
    }
    if (seconds < secondsPerHour) {
        return `${Math.round(seconds / secondsPerMinute)} min ago`;
    }
    if (seconds < secondsPerDay) {
        return `${Math.floor(seconds / secondsPerHour)} h ago`;
    }
    if (seconds < secondsPerMonth) {
        return `${Math.floor(seconds / secondsPerDay)} d ago`;
    }
    if (seconds < secondsPerYear) {
        return `${Math.floor(seconds / secondsPerMonth)} mo ago`;
    }
    return `${Math.floor(seconds / secondsPerYear)} y ago`;
}

export function absoluteTime(value) {
    const date = toDate(value);
    if (date === null) {
        return "";
    }
    return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

// host name without a leading "www.", or "" for a string that is not an URL
export function hostname(url) {
    try {
        return new URL(url).hostname.replace(/^www\./, "");
    } catch {
        return "";
    }
}

// 2026-12-09T14:01:12Z, without milliseconds
export function utcDatetimeText(date) {
    return date.toISOString().slice(0, 19) + "Z";
}

// 2026-12-09 14:01 UTC
export function utcMinuteText(date) {
    const isoText = date.toISOString();
    return `${isoText.slice(0, 10)} ${isoText.slice(11, 16)} UTC`;
}
