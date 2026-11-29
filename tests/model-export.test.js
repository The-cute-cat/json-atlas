import test from 'node:test';
import assert from 'node:assert/strict';
import { generateModel } from '../src/model-export.js';

test('Java separates Boolean naming from Lombok and keeps original JSON keys', () => {
  const value = {is_ready:true, ready:false, is_open:null, 'x.y':4, class:7};
  const plain = generateModel(value, {className:'job status', booleanNaming:'strip'});
  assert.equal(plain.name, 'JobStatus');
  assert.match(plain.text, /@JsonProperty\("is_ready"\)\n    private boolean ready;/);
  assert.match(plain.text, /boolean isReady\(\)/);
  assert.match(plain.text, /void setReady2\(boolean value\)/);
  assert.match(plain.text, /@JsonProperty\("x.y"\)/);
  const lombok = generateModel({ready:true, lights:[true, null]}, {lombok:true, booleanNaming:'prefix'});
  assert.match(lombok.text, /@lombok.Getter/);
  assert.match(lombok.text, /private boolean isReady;/);
  assert.match(lombok.text, /List<Boolean> lights/);
  assert.doesNotMatch(lombok.text, /void setReady/);
});

test('export infers merged array shapes, optional properties and heterogeneous values', () => {
  const value = [{id:1, details:{name:'a'}, result:true}, {id:1.5, details:null, result:'pending'}];
  const ts = generateModel(value, {language:'typescript', typeAlias:true});
  assert.match(ts.text, /export type Root = Array<RootItem>/);
  assert.match(ts.text, /"id": number/);
  assert.match(ts.text, /"details": RootItemDetails \| null/);
  assert.match(ts.text, /"result": boolean \| string/);
  const python = generateModel([{value:false}, {}], {language:'python'});
  assert.match(python.text, /value: bool \| None = Field\(default=None, alias="value"\)/);
  assert.match(python.text, /RootModel\[list\[RootItem\]\]/);
  assert.match(generateModel(value, {language:'rust'}).text, /pub id: f64/);
});

test('language-specific source handles scalar roots, unusual keys and identifier clashes', () => {
  const value = {'a,b':4, '':1, '$cost\f':false, café:'☕', 'x-y':4, 'x_y':5};
  assert.match(generateModel(value, {language:'go'}).text, /"a,b": value.AB/);
  assert.match(generateModel(value, {language:'go'}).text, /fields\[""\]/);
  assert.match(generateModel(value, {language:'kotlin', mutable:true}).text, /var xY2: Long/);
  assert.match(generateModel(value, {language:'rust'}).text, /\$cost\\u\{c\}/);
  assert.match(generateModel(value, {language:'csharp'}).text, /\[JsonPropertyName\("café"\)\]/);
  assert.match(generateModel(null, {language:'csharp'}).text, /record struct Root\(JsonElement\? Value\)/);
  assert.match(generateModel(false).text, /JsonCreator.Mode.DELEGATING/);
});

test('opt-in record, decimal and timestamp export uses complete field samples', () => {
  const value = [
    {id:1, status:'ready', stamp:'2025-01-01T00:00:00Z', day:'2025-02-30', hashCode:1},
    {id:1.25, status:'done', stamp:'2025-01-01T03:00:00+03:00', day:'2025-02-28', hashCode:1}
  ];
  const {text, diagnostics} = generateModel(value, {
    javaStyle:'record', javaNumbers:'decimal', timeTypes:'offset', enumCandidates:true, dateCandidates:true, lombok:true
  });
  assert.match(text, /public record Root\(List<RootItem> value\)/);
  assert.match(text, /import java.time.OffsetDateTime;/);
  assert.match(text, /BigDecimal id/);
  assert.match(text, /String day/);
  assert.match(text, /hashCode2/);
  assert.doesNotMatch(text, /@lombok|import java.time.LocalDate/);
  assert.deepEqual(diagnostics, {enums:['RootItem.status','RootItem.stamp','RootItem.day'], dates:['RootItem.stamp']});
});

test('advanced options produce the selected library, schemas and compatible derives', () => {
  const input = [{state:'ready','complex,key':1.5}, {state:'done'}];
  const zod = generateModel(input, {language:'typescript', zod:true, readonly:true, literals:true});
  assert.match(zod.text, /\["complex,key"\]: z.number\(\).optional\(\)/);
  assert.match(zod.text, /z.enum\(\["ready","done"\]\)/);
  assert.match(zod.text, /z.array\(RootItemSchema\).readonly\(\)/);
  const go = generateModel(input, {language:'go', goNumericString:true, goOmit:true, goPackage:'package'});
  assert.match(go.text, /^package models/);
  assert.match(go.text, /if value.ComplexKey != nil/);
  assert.equal(go.warnings.length, 1);
  const rust = generateModel(input, {language:'rust', rustHash:true, rustDefault:true, stringEnums:true, rustOmit:true});
  assert.match(rust.text, /#\[default\]/);
  assert.doesNotMatch(rust.text, /, Hash/);
  assert.match(rust.text, /Option::is_none/);
  const csharp = generateModel(input, {language:'csharp', csharpNewtonsoft:true, csharpRecord:true, csharpRequired:true, stringEnums:true});
  assert.match(csharp.text, /Required = Required.Always/);
  assert.match(csharp.text, /EnumMember\(Value = "ready"\)/);
  assert.doesNotMatch(csharp.text, /System.Text.Json/);
});

test('Rust renames reserved keywords without losing original JSON keys or colliding with other fields', () => {
  const {text} = generateModel({try:1, try_2:2, abstract:3, gen:4, self:5}, {
    language:'rust', rustNaming:'snake_case'
  });
  assert.match(text, /#\[serde\(rename = "try"\)\]\n    pub try_2: i64,/);
  assert.match(text, /#\[serde\(rename = "try_2"\)\]\n    pub try_2_2: i64,/);
  for(const field of ['abstract','gen','self']){
    assert.ok(text.includes(`#[serde(rename = "${field}")]\n    pub ${field}_2: i64,`));
  }
});

test('Go imports time only for inferred types, including array elements and scalar roots', () => {
  const options = {language:'go', timeTypes:true};
  const stamp = '2025-01-01T00:00:00Z';
  for(const sample of [{'time.Time':true}, {'a,time.Time':true}, {day:'2025-01-01'}]){
    assert.doesNotMatch(generateModel(sample, options).text, /import "time"/);
  }
  assert.match(generateModel({stamps:[stamp]}, options).text, /import "time"[\s\S]+Stamps \[\]time\.Time/);
  assert.match(generateModel(stamp, options).text, /import "time"[\s\S]+type Root = time\.Time/);
});

test('Java Record counts constructor slots for primitive, boxed and nested fields', () => {
  const integers = count => Object.fromEntries(Array.from({length:count}, (_, index) => ['n' + index, index]));
  const options = {javaStyle:'record'};
  assert.match(generateModel({...integers(126), score:0.5}, options).text, /public record Root/);
  assert.throws(() => generateModel({...integers(127), ready:true}, options), /Root.*parameter limit|Root.*参数上限/);
  assert.throws(() => generateModel([{details:integers(128)}], options), /RootItemDetails.*parameter limit|RootItemDetails.*参数上限/);
  assert.match(generateModel(integers(254), {...options, javaNumbers:'boxed'}).text, /public record Root/);
  assert.throws(() => generateModel(integers(255), {...options, javaNumbers:'boxed'}), /Root.*parameter limit|Root.*参数上限/);
  assert.match(generateModel(integers(128), {javaStyle:'plain'}).text, /public class Root/);
});
