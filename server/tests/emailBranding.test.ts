import {test} from 'node:test'
import assert from 'node:assert/strict'
import {brandingFromSettings,safeBrandUrl,wrapWithEmailLayout} from '../../src/lib/templateEngine'

const brand={sender_name:'Orion & "Team"',sender_logo_url:'https://assets.example.invalid/logo.png?x=1&y=2',sender_website:'https://example.invalid/',sender_address:'<Office>'}
test('shared wrapper preserves authored body and uses escaped configured HTTPS branding with inline image sizing',()=>{
 const body='<p>Merhaba <strong>ekip</strong></p>'
 const html=wrapWithEmailLayout(body,brand)
 assert.ok(html.includes(body))
 assert.ok(html.includes('src="https://assets.example.invalid/logo.png?x=1&amp;y=2"'))
 assert.ok(html.includes('width="160"'))
 assert.ok(html.includes('alt="Orion &amp; &quot;Team&quot;"'))
 assert.ok(html.includes('&lt;Office&gt;'))
 assert.ok(html.includes('role="presentation"'))
 assert.equal(wrapWithEmailLayout(html,brand),html)
 const changed=wrapWithEmailLayout(html,{...brand,sender_logo_url:'https://assets.example.invalid/new.png'})
 assert.equal(changed.split('orion-mail-layout:v2').length-1,1)
 assert.ok(changed.includes('new.png'));assert.ok(!changed.includes('logo.png'));assert.ok(changed.includes(body))
})
test('unsafe or missing URL falls back to visible escaped brand text',()=>{
 for(const bad of [null,'http://example.invalid/x','javascript:alert(1)','https://a:b@example.invalid/logo','https://example.invalid/a b','data:image/png;base64,AA']){
  assert.equal(safeBrandUrl(bad),null)
  const html=wrapWithEmailLayout('<p>Content</p>',{...brand,sender_logo_url:bad,sender_website:bad})
  assert.ok(!html.includes('<img '));assert.ok(!html.includes('<a href='))
  assert.ok(html.includes('Orion &amp; &quot;Team&quot;'))
 }
 assert.equal(brandingFromSettings({sender_name:'  ',sender_logo_url:'https://example.invalid/a%20b.png'}).sender_name,'Community')
})
test('known legacy wrapper is replaced without duplicating the old header or discarding authored body',()=>{
 const legacy='<!DOCTYPE html><html lang="tr"><head></head><body><div class="email-wrapper"><div class="email-header"><img src="https://old.example.invalid/logo.png"></div><div class="email-body"><div><p>Keep me</p></div></div><div class="email-footer">Old footer</div></div></body></html>'
 const html=wrapWithEmailLayout(legacy,brand)
 assert.ok(html.includes('<div><p>Keep me</p></div>'))
 assert.ok(!html.includes('old.example.invalid'));assert.ok(!html.includes('Old footer'))
 assert.equal(html.split('orion-mail-layout:v2').length-1,1)
})
