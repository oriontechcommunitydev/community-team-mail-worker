// Project-specific AST lint; no extra package installation required.
import ts from 'typescript'
import {readdir,readFile} from 'node:fs/promises'
import {join} from 'node:path'
async function walk(dir){return (await Promise.all((await readdir(dir,{withFileTypes:true})).map(e=>e.isDirectory()?walk(join(dir,e.name)):join(dir,e.name)))).flat()}
let failures=0
for(const file of [...await walk('src'),...await walk('server'),'vite.config.ts'].filter(p=>/\.tsx?$/.test(p))){
 const source=ts.createSourceFile(file,await readFile(file,'utf8'),ts.ScriptTarget.Latest,true,file.endsWith('.tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS)
 const report=(node,reason)=>{const {line}=source.getLineAndCharacterOfPosition(node.getStart(source));console.error(file+':'+(line+1)+': '+reason);failures++}
 function visit(node){
  if(ts.isDebuggerStatement(node))report(node,'debugger statement')
  if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)&&node.expression.text==='eval')report(node,'dynamic eval')
  if(file.startsWith('src/')){
   if(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)&&node.expression.name.text==='from'&&node.expression.expression.getText(source)==='supabase')report(node,'browser database access')
   if(ts.isImportDeclaration(node)&&ts.isStringLiteral(node.moduleSpecifier)&&/(^|\/)server(\/|$)/.test(node.moduleSpecifier.text))report(node,'server module imported into browser')
   if(ts.isPropertyAccessExpression(node)&&node.name.text.startsWith('VITE_')&&/SECRET|SERVICE_ROLE|BREVO_API_KEY/.test(node.name.text))report(node,'secret in browser environment')
  }
  ts.forEachChild(node,visit)
 }
 visit(source)
}
if(failures)process.exitCode=1
else console.log('Project lint passed')
