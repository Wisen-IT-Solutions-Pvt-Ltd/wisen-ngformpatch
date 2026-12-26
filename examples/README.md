# Examples

These files are type-checked with the library, and `tests/integration/examples.test.ts` runs them.

| File | Shows |
|---|---|
| [customer-editor.ts](customer-editor.ts) | A complete editor: `prepare()`, `HttpClient`, ETag, `accept()`, errors and undo |
| [order-editor.ts](order-editor.ts) | A keyed `FormArray` with JSON Patch, and rows whose id the server creates |
| [app.routes.ts](app.routes.ts) | The unsaved-changes guard with your own dialog |
| [shared-config.ts](shared-config.ts) | One configuration for several forms, dates and custom equality |
| [custom-format.ts](custom-format.ts) | Other field names on the server, without a mapping layer |
| [signal-form.ts](signal-form.ts) | The model signal of a Signal Form |
