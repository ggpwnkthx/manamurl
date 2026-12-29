declare module "*Containerfile" {
  const text: string;

  // biome-ignore lint/style/noDefaultExport: text imports use the default export
  export { text as default };
}

declare module "*.sh" {
  const text: string;

  // biome-ignore lint/style/noDefaultExport: text imports use the default export
  export { text as default };
}
