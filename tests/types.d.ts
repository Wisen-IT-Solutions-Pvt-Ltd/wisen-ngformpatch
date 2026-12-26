declare module 'json-merge-patch' {
  const api: { apply(target: unknown, patch: unknown): unknown };
  export default api;
}
