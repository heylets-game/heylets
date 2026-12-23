// The little of a page that the playback's modules ask for as they are loaded. Imported before them.
Object.assign(globalThis, {
  location: { search: "", hostname: "localhost" },
  document: { hidden: false, getElementById: () => null, querySelectorAll: () => [] },
});
