import { updateAgesIn } from "./ages.js";
import { entriesPerPage, renderEntry, renderMoreArea } from "./entry-markup.js";

export function moreAction({ loadResult, shownCount, pageBuiltAt }) {
    if (!loadResult.ok || loadResult.site.builtAt !== pageBuiltAt) {
        return { kind: "followLink" };
    }
    const { entries } = loadResult.site;
    const builtAt = new Date(loadResult.site.builtAt);
    const nextEntries = entries.slice(shownCount, shownCount + entriesPerPage);
    const entryMarkup = nextEntries.map((entry, index) => renderEntry(entry, shownCount + index + 1, builtAt));
    const moreAreaMarkup = renderMoreArea({ shownCount: shownCount + nextEntries.length, totalCount: entries.length, builtAt });
    return { kind: "addEntries", entryMarkup: entryMarkup.join("\n"), moreAreaMarkup };
}

async function loadSite() {
    try {
        const response = await fetch("entries.json");
        if (!response.ok) {
            return { ok: false };
        }
        return { ok: true, site: await response.json() };
    } catch {
        return { ok: false };
    }
}

async function showMoreEntries(event) {
    const moreLink = event.target.closest(".more-link");
    if (moreLink === null) {
        return;
    }
    event.preventDefault();

    const list = document.querySelector(".entry-list");
    const shownCount = list.lastElementChild.value;
    const action = moreAction({ loadResult: await loadSite(), shownCount, pageBuiltAt: moreLink.dataset.builtAt });
    if (action.kind === "followLink") {
        window.location.assign(moreLink.href);
        return;
    }

    const firstNewIndex = list.children.length;
    list.insertAdjacentHTML("beforeend", action.entryMarkup);
    updateAgesIn(list);
    moreLink.closest(".more-area").outerHTML = action.moreAreaMarkup;
    list.children[firstNewIndex].querySelector("a").focus({ preventScroll: true });
}

if (typeof document !== "undefined") {
    document.addEventListener("click", showMoreEntries);
}
