// Type-checks every ```typescript block of the README and docs against the
// library source, and checks relative links, anchors and error codes.
// Names such as `form` and `tracker` that a block does not declare come from PRELUDE.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import ts from 'typescript';

const PRELUDE = `
import type { HttpClient as Http } from '@angular/common/http';
import type { FormArray as FA, FormControl as FC, FormGroup as FG, AbstractControl as AC } from '@angular/forms';
import type { FormPatchTracker as Tracker } from 'wisen-ngformpatch';
interface Customer { id: number; name: string; email: string; age: number; updatedAt: string; middleName: string | null; address: { city: string; country: string } }
type Row = FG<{ id: FC<number | null>; name: FC<string>; quantity: FC<number> }>;
declare global {
  const form: FG<{ id: FC<number>; name: FC<string>; email: FC<string>; age: FC<number>; updatedAt: FC<string>; middleName: FC<string | null>; address: FG<{ city: FC<string>; country: FC<string> }>; products: FA<Row> }>;
  const tracker: Tracker<Customer>;
  const http: Http;
  const url: string;
  const etag: string;
  const serverData: Customer;
  const createRow: (value: { id: number | null; name: string; quantity: number }) => Row;
  const createNickname: (value: string) => AC;
}
export {};
`;
const files = ['README.md', 'CONTRIBUTING.md', 'SECURITY.md', 'CHANGELOG.md', 'examples/README.md', ...readdirSync('docs').filter((f) => f.endsWith('.md')).map((f) => `docs/${f}`)];
const out = resolve('node_modules/.cache/docs-check');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'prelude.ts'), PRELUDE);
const problems = [];
const blocks = new Map();
const slug = (h) => h.toLowerCase().replace(/`/g, '').replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-');

for (const file of files) {
  const text = readFileSync(file, 'utf8').replace(/\r/g, '');
  for (const m of text.matchAll(/^```typescript\n([\s\S]*?)^```/gm)) {
    const name = join(out, `block${blocks.size}.ts`);
    blocks.set(name.replace(/\\/g, '/'), `${file}:${text.slice(0, m.index).split('\n').length}`);
    const lines = m[1].split('\n');
    const imports = [...m[1].matchAll(/^import [\s\S]*?;$/gm)].map((i) => i[0]);
    const body = imports.reduce((b, i) => b.replace(i, ''), lines.join('\n'));
    // Component members and top-level declarations with \`export\` stay at module level.
    writeFileSync(name, `import './prelude';\n${imports.join('\n')}\n${/^export |^@Component|^class /m.test(body) ? body : `async function block() {\n${body}\n}\nvoid block;`}\n`);
  }
  const prose = text.replace(/```[\s\S]*?```/g, '');
  for (const [, link] of prose.matchAll(/\]\(([^)\s]+)[^)]*\)/g)) {
    if (/^(https?:|mailto:)/.test(link)) continue;
    const [path, anchor] = link.split('#');
    const target = path ? join(dirname(file), path) : file;
    if (!existsSync(target)) problems.push(`${file}: broken link ${link}`);
    else if (anchor && ![...readFileSync(target, 'utf8').matchAll(/^#+ (.+)$/gm)].some((h) => slug(h[1]) === anchor)) problems.push(`${file}: broken anchor ${link}`);
  }
}

const codes = readFileSync('docs/error-codes.md', 'utf8');
for (let i = 1; i <= 21; i++) {
  const code = `NFP${String(i).padStart(3, '0')}`;
  if (!codes.includes(`## ${code}`)) problems.push(`docs/error-codes.md: ${code} is missing`);
}

const { config } = ts.readConfigFile('tsconfig.json', (f) => readFileSync(f, 'utf8'));
const { options } = ts.parseJsonConfigFileContent({ compilerOptions: { ...config.compilerOptions, noUnusedLocals: false, noUnusedParameters: false, noEmit: true, sourceMap: false }, files: [] }, ts.sys, process.cwd());
const program = ts.createProgram([join(out, 'prelude.ts'), ...blocks.keys()], options);
for (const d of ts.getPreEmitDiagnostics(program)) {
  const where = blocks.get(d.file?.fileName ?? '') ?? d.file?.fileName ?? '';
  problems.push(`${where}: ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`);
}
if (problems.length) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`${blocks.size} code blocks type-checked in ${files.length} files; links and error codes are fine.`);
}
