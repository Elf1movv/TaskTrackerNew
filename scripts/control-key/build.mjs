// Build only. The project already pins TypeScript. Never search for parent config files.
import { createHash } from "node:crypto"
import { readFile, writeFile } from "node:fs/promises"
import { posix } from "node:path"
import { runInNewContext } from "node:vm"

const compiler = process.argv[2] === "--isolated" ? "compiler.cjs" : "../../node_modules/typescript/lib/typescript.js"
const context = { module: { exports: {} } }
runInNewContext(await readFile(compiler, "utf8"), context)
const ts = context.module.exports
const modules = new Map()
const aliases = new Map([["age-encryption", "node_modules/age-encryption/dist/index.js"],
  ["@scure/base", "node_modules/@scure/base/index.js"]])

async function include(id) {
  if (modules.has(id)) return
  if (!/^(?:page\.mjs|key\.mjs|node_modules\/(?:age-encryption\/dist|@noble\/(?:ciphers|curves|hashes|post-quantum)|@scure\/base)\/[\w/-]+\.js)$/.test(id)) throw Error(id)
  modules.set(id, null)
  const source = await readFile(id, "utf8")
  const deps = {}
  const tree = ts.createSourceFile(id, source, ts.ScriptTarget.Latest)
  for (const node of tree.statements) {
    if (!node.moduleSpecifier) continue
    const name = node.moduleSpecifier.text
    const target = aliases.get(name) ?? (name.startsWith(".")
      ? posix.join(posix.dirname(id), name) : "node_modules/" + name)
    await include(target)
    deps[name] = target
  }
  const code = ts.transpileModule(source, {
    fileName: "file.js",
    compilerOptions: { allowJs: true, noResolve: true, removeComments: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText
  modules.set(id, `[function(exports,require){\n${code}\n},${JSON.stringify(deps)}]`)
}
await include("page.mjs")
const bundled = `(()=>{"use strict";const modules={${Array.from(modules, ([id, code]) => JSON.stringify(id)+":"+code).join(",\n")}};
const cache=new Map();
function load(id){
  if(cache.has(id))return cache.get(id);
  const [init,deps]=modules[id], exports={};
  cache.set(id,exports);
  init(exports,name=>load(deps[name]));
  return exports;
}
load("page.mjs");
})();`
const licenses = await Promise.all(["age-encryption", "@noble/ciphers", "@noble/curves",
  "@noble/hashes", "@noble/post-quantum", "@scure/base"].map(async name =>
  name + "\n" + await readFile("node_modules/" + name + "/LICENSE", "utf8")))
const js = (bundled + "\n/*!\n" + licenses.join("\n") + "\n*/").replaceAll("\r\n", "\n")
if (/<\/script/i.test(js)) throw Error("unsafe inline script")
const digest = createHash("sha256").update(js).digest("base64")
const template = await readFile("template.html", "utf8")
const html = template.replace("__HASH__", digest).replace("__SCRIPT__", () => js)
await writeFile("control-key.html", html, { flag: "wx" })