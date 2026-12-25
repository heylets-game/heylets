import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { later } from "../src/client/later";

const Place = ({ name }: { name: string }) => createElement("p", null, name);

describe("a screen fetched later", () => {
  it("shows nothing until it has come, and then is drawn at once", async () => {
    let asked = 0;
    const Screen = later(() => (asked++, Promise.resolve(Place)));
    expect(asked).toBe(0);
    expect(renderToStaticMarkup(createElement(Screen, { name: "Atlas" }))).toBe("");
    await Screen.ahead();
    expect(renderToStaticMarkup(createElement(Screen, { name: "Atlas" }))).toBe("<p>Atlas</p>");
    await Screen.ahead();
    expect(asked).toBe(1);
  });

  it("is asked for again after a fetch ahead that failed", async () => {
    let asked = 0;
    const Screen = later(() => (++asked === 1 ? Promise.reject(new Error("offline")) : Promise.resolve(Place)));
    await Screen.ahead();
    expect(renderToStaticMarkup(createElement(Screen, { name: "Map" }))).toBe("");
    await Screen.ahead();
    expect(asked).toBe(2);
    expect(renderToStaticMarkup(createElement(Screen, { name: "Map" }))).toBe("<p>Map</p>");
  });
});
