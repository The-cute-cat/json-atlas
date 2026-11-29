import { t } from './i18n.js';

const modelLanguages = {
  java: { extension:'java', types:['String','long','double','boolean','Object'] },
  kotlin: { extension:'kt', types:['String','Long','Double','Boolean','JsonElement'] },
  typescript: { extension:'ts', types:['string','number','number','boolean','unknown'] },
  csharp: { extension:'cs', types:['string','long','double','bool','JsonElement'] },
  python: { extension:'py', types:['str','int','float','bool','Any'] },
  go: { extension:'go', types:['string','int64','float64','bool','any'] },
  rust: { extension:'rs', types:['String','i64','f64','bool','Value'] }
};

const fieldKeywords = {
  java: 'abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new null package private protected public record return sealed short static strictfp super switch synchronized this throw throws transient true try var void volatile while yield false',
  kotlin: 'as break class continue do else false for fun if in interface is null object package return super this throw true try typealias typeof val var when while',
  python: 'and as assert async await break class continue def del elif else except false finally for from global if import in is lambda none nonlocal not or pass raise return true try while with yield model_config model_fields model_computed_fields',
  rust: 'abstract as async await become box break const continue crate do dyn else enum extern false final fn for gen if impl in let loop macro match mod move mut override priv pub ref return self static struct super trait true try type typeof union unsafe unsized use virtual where while yield'
};
const reservedTypes = 'Any Array ArrayList BaseModel Boolean ConfigDict Converter Default Deserialize Deserializer Double Field Getter JsonAutoDetect JsonConverter JsonCreator JsonElement JsonProperty JsonPropertyName JsonSerializer JsonSerializerOptions JsonValue List Long MarshalJSON Object Option RootModel Self SerialName Serializable Serialize Setter String Type UnmarshalJSON Utf8JsonReader Utf8JsonWriter Value Vec';
const primitiveKinds = ['string','integer','number','boolean'];
const goKeywords = new Set('break default func interface select case defer go map struct chan else goto package switch const fallthrough if range type continue for import return var'.split(' '));
const validGoPackage = value => typeof value === 'string' && /^[a-z][a-z0-9_]*$/.test(value) && !goKeywords.has(value);
const rustCanHash = classes => classes.every(({fields}) => fields.every(f => !/\b(?:f64|Value)\b/.test(f.type)));
const capital = value => value[0].toUpperCase() + value.slice(1);
const shape = () => ({ types:new Map(), nullable:false });

function observe(model, value, options, depth = 0){
  if(depth > 128) throw new Error(t('导出数据类最多支持 128 层嵌套。'));
  if(value === null){ model.nullable = true; return; }
  let kind = Array.isArray(value) ? 'array' : typeof value;
  if(kind === 'number' && Number.isSafeInteger(value)) kind = 'integer';
  if(kind === 'array'){
    if(!model.types.has(kind)) model.types.set(kind, shape());
    for(const item of value) observe(model.types.get(kind), item, options, depth + 1);
  }else if(kind === 'object'){
    if(!model.types.has(kind)) model.types.set(kind, {count:0, fields:new Map()});
    const object = model.types.get(kind);
    object.count++;
    for(const key of Object.keys(value)){
      if(!object.fields.has(key)) object.fields.set(key, {seen:0, shape:shape()});
      const field = object.fields.get(key);
      field.seen++;
      observe(field.shape, value[key], options, depth + 1);
    }
  }else if(kind === 'string' && (options.enumCandidates || options.dateCandidates || options.literals || options.stringEnums || options.timeTypes)){
    model.types.set(kind, true);
    const strings = model.strings ??= {values:new Set(), date:true, dateKind:undefined};
    if(strings.values.size <= 8 && value.length <= 128) strings.values.add(value);
    if(value.length > 128) strings.tooLong = true;
    if((options.dateCandidates || options.timeTypes) && strings.date){
      const dateKind = isIsoDate(value) && (value.length === 10 ? 'date' : 'datetime');
      if(!dateKind || (strings.dateKind && strings.dateKind !== dateKind)) strings.date = false;
      else strings.dateKind = dateKind;
    }
  }else model.types.set(kind, true);
}

function isIsoDate(value){
  const match = /^\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d))?$/.test(value);
  if(!match || !Number.isFinite(Date.parse(value))) return false;
  const day = value.slice(0, 10);
  return new Date(day).toISOString().slice(0, 10) === day;
}

function words(value){
  return value.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .slice(0, 96).match(/[a-zA-Z0-9]+/g)?.map(s => s.toLowerCase()) || [];
}

function identifier(value, style, fallback){
  const parts = words(value);
  if(!parts.length) return fallback;
  const pascal = parts.map(capital).join('');
  const name = style === 'pascal' ? pascal : style === 'snake' ? parts.join('_') : pascal[0].toLowerCase() + pascal.slice(1);
  return /^[0-9]/.test(name) ? fallback + (style === 'snake' ? '_' : '') + name : name;
}

function unique(base, names, separator = ''){
  let name = base;
  for(let i = 2; names.has(name); i++) name = base + separator + i;
  names.add(name);
  return name;
}

function quote(key, language){
  // Go and Rust strings require Unicode scalar values. Reject unpaired UTF-16.
  if((language === 'go' || language === 'rust') && /[\uD800-\uDFFF]/u.test(key)){
    throw new Error(t('所选语言无法保留包含未配对 Unicode 代理字符的字段名。'));
  }
  if(language === 'rust'){
    return '"' + key.replace(/["\\\u0000-\u001f]/g, char => {
      if(char === '"' || char === '\\') return '\\' + char;
      return '\\u{' + char.charCodeAt(0).toString(16) + '}';
    }) + '"';
  }
  if(language === 'java'){
    return '"' + key.replace(/["\\\u0000-\u001f]/g, char => {
      if(char === '"' || char === '\\') return '\\' + char;
      return '\\' + char.charCodeAt(0).toString(8).padStart(3, '0');
    }).replace(/[\uD800-\uDFFF]/gu, char => '\\u' + char.charCodeAt(0).toString(16)) + '"';
  }
  if(language === 'kotlin'){
    return '"' + key.replace(/["$\\\u0000-\u001f\uD800-\uDFFF]/gu, char => {
      if(char === '"' || char === '$' || char === '\\') return '\\' + char;
      return '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0');
    }) + '"';
  }
  return JSON.stringify(key);
}

export function generateModel(value, options = {}){
  const {language = 'java', className, booleanNaming = 'preserve', javaNumbers, csharpDecimal,
    enumCandidates, dateCandidates, literals, readonly, missingNullable} = options;
  if(!Object.hasOwn(modelLanguages, language)) throw new Error(t('请选择导出语言。'));
  const {extension, types} = modelLanguages[language];
  const classes = [];
  const enums = [];
  const diagnostics = {enums:[], dates:[]};
  const names = new Set((reservedTypes + ' BigDecimal ExactNumber System Serializable JsonRequired JToken Instant LocalDate OffsetDateTime JsonReader JsonWriter JsonStringEnumConverter JsonStringEnumMemberName Enum Newtonsoft').split(' '));
  let usesExactNumber = false;
  let requested = identifier(className || '', 'pascal', 'Root');
  if(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(requested)) requested += 'Model';
  const root = unique(requested, names);
  const schema = shape();
  observe(schema, value, options);

  function typeFor(model, hint, {optional = false, boxed = false, rootObject = false} = {}){
    const entries = [...model.types].filter(([kind]) => kind !== 'integer' || !model.types.has('number'));
    const ts = language === 'typescript';
    const nullable = model.nullable || (optional && (!ts || missingNullable));
    if(ts && options.zod){
      const variants = entries.map(([kind, contents]) => {
        if(kind === 'object') return addClass(contents, rootObject ? root : unique(hint, names)) + 'Schema';
        if(kind === 'array') return `z.array(${typeFor(contents, hint + 'Item')})${readonly ? '.readonly()' : ''}`;
        if(kind === 'string' && literals && isEnumCandidate(model)) return `z.enum(${JSON.stringify([...model.strings.values])})`;
        return {boolean:'z.boolean()', string:'z.string()', integer:'z.number()', number:'z.number()'}[kind];
      });
      let result = variants.length > 1 ? `z.union([${[...new Set(variants)].join(', ')}])`
        : variants[0] || (model.nullable ? 'z.null()' : 'z.unknown()');
      if(nullable && variants.length) result += '.nullable()';
      return optional ? result + '.optional()' : result;
    }
    let rendered = entries.length === 0 || (!ts && entries.length > 1) ? types[4] : null;
    if(rendered === null){
      const variants = new Set(entries.map(([kind, contents]) => {
        if(kind === 'object') return addClass(contents, rootObject ? root : unique(hint, names));
        if(kind === 'array'){
          const item = typeFor(contents, hint + 'Item', {boxed:true});
          return {java:`List<${item}>`, kotlin:`List<${item}>`, typescript:`${readonly ? 'ReadonlyArray' : 'Array'}<${item}>`, csharp:`List<${item}>`,
            python:`list[${item}]`, go:`[]${item}`, rust:`Vec<${item}>`}[language];
        }
        if(kind === 'string' && ts && literals && isEnumCandidate(model)){
          return [...model.strings.values].map(value => quote(value)).join(' | ');
        }
        if(kind === 'string' && entries.length === 1 && model.strings?.date && options.timeTypes){
          const date = model.strings.dateKind === 'date';
          if(language === 'java') return date ? 'LocalDate' : options.timeTypes === 'offset' ? 'OffsetDateTime' : 'Instant';
          if(language === 'rust') return date ? 'chrono::NaiveDate' : 'chrono::DateTime<chrono::FixedOffset>';
          if(language === 'go' && !date) return 'time.Time';
        }
        if(kind === 'string' && entries.length === 1 && options.stringEnums && ['kotlin','python','go','rust','csharp'].includes(language) && isEnumCandidate(model)){
          const name = unique(hint + 'Enum', names);
          const used = new Set(['Self']);
          const members = [...model.strings.values].map(value => ({value, name:unique(identifier(value, 'pascal', 'Member'), used)}));
          enums.push({name, members});
          return name;
        }
        if(language === 'java'){
          if(javaNumbers === 'decimal' && (kind === 'integer' || kind === 'number')) return 'BigDecimal';
          if(nullable || boxed || (javaNumbers === 'boxed' && kind !== 'boolean')){
            return {integer:'Long', number:'Double', boolean:'Boolean', string:'String'}[kind];
          }
        }
        if(language === 'csharp' && csharpDecimal && kind === 'number') return 'decimal';
        if(language === 'go' && options.goNumericString && (kind === 'number' || kind === 'integer')){
          usesExactNumber = true;
          return 'ExactNumber';
        }
        return types[primitiveKinds.indexOf(kind)];
      }));
      rendered = [...variants].join(' | ');
    }
    if(!nullable) return rendered;
    if(language === 'kotlin' || language === 'csharp') return rendered + '?';
    if(ts) return rendered === 'unknown' ? rendered : rendered + ' | null';
    if(language === 'python') return rendered + ' | None';
    if(language === 'go') return rendered === 'any' ? rendered : '*' + rendered;
    if(language === 'rust') return `Option<${rendered}>`;
    return rendered;
  }

  function addClass(object, name){
    const pascal = language === 'csharp' || language === 'go';
    const snake = language === 'python' || language === 'rust';
    const used = new Set((fieldKeywords[language] || '').split(' '));
    if(language === 'java' && options.javaStyle === 'record'){
      for(const name of ['clone','finalize','getClass','hashCode','notify','notifyAll','toString','wait']) used.add(name);
    }
    if(language === 'csharp'){
      used.add(name);
      if(options.csharpRecord) for(const member of ['Clone','EqualityContract','PrintMembers','Equals','GetHashCode','ToString','Deconstruct']) used.add(member);
    }
    if(language === 'go'){ used.add('MarshalJSON'); used.add('UnmarshalJSON'); }
    const accessors = new Set(['class']);
    const fields = [];
    for(const [key, field] of object.fields){
      if(language === 'typescript' && options.zod && key === '__proto__'){
        throw new Error(t('Zod 模式无法保留 __proto__ 字段，请选择 TypeScript 类型声明。'));
      }
      const optional = field.seen < object.count;
      const label = identifier(key, 'pascal', 'Field');
      const type = typeFor(field.shape, name + label, {optional});
      if(field.shape.types.size === 1 && field.shape.types.has('string')){
        if(enumCandidates && isEnumCandidate(field.shape)) diagnostics.enums.push(`${name}.${key}`);
        if(dateCandidates && field.shape.strings?.date) diagnostics.dates.push(`${name}.${key}`);
      }
      let base = identifier(key, pascal ? 'pascal' : snake ? 'snake' : 'camel', pascal ? 'Field' : 'field');
      const primitiveBoolean = type === 'boolean' && language === 'java';
      if(language === 'java' && (type === 'Boolean' || primitiveBoolean)){
        if(booleanNaming === 'strip') base = base.replace(/^is([A-Z])/, (_, letter) => letter.toLowerCase());
        if(booleanNaming === 'prefix' && !/^is[A-Z]/.test(base)) base = 'is' + capital(base);
      }
      if(language === 'python' && /^(model_|str$|bool$|int$|float$|list$|field$|dict$|json$|copy$|schema$|schema_json$|validate$|construct$|parse_|from_orm$|update_forward_refs$)/.test(base)){
        base = 'field_' + base;
      }
      let fieldName = unique(base, used, snake ? '_' : '');
      const beanName = field => (primitiveBoolean || language === 'kotlin') && /^is[A-Z]/.test(field) ? field.slice(2) : capital(field);
      let bean = beanName(fieldName);
      if(language === 'java' || language === 'kotlin'){
        while(accessors.has(bean.toLowerCase())){
          fieldName = unique(base, used);
          bean = beanName(fieldName);
        }
        accessors.add(bean.toLowerCase());
      }
      fields.push({key, name:fieldName, type, optional, nullable:field.shape.nullable, getter:(primitiveBoolean ? 'is' : 'get') + bean, setter:'set' + bean});
    }
    classes.push({name, fields});
    return name;
  }

  const isRootClass = schema.types.has('object');
  const rootType = typeFor(schema, root, {rootObject:isRootClass});
  const result = renderers[language]({classes, enums, root, rootType, isRootClass, options, usesExactNumber});
  const warnings = [];
  if(language === 'go' && options.goPackage && !validGoPackage(options.goPackage)) warnings.push(t('Go 包名无效，已使用 models。'));
  if(language === 'rust' && options.rustHash && !rustCanHash(classes)) warnings.push(t('模型含浮点或通用 JSON 值，已省略 Hash 派生。'));
  if(language === 'rust' && options.rustDefault && options.timeTypes) warnings.push(t('启用时间类型时已省略 Default 派生。'));
  return {name:root, extension, diagnostics, warnings, text:result.trimEnd() + '\n'};
}

function isEnumCandidate(model){
  const strings = model.strings;
  return strings && !strings.tooLong && strings.values.size >= 2 && strings.values.size <= 8;
}

const indent = (text, spaces = 4) => text.split('\n').map(line => line ? ' '.repeat(spaces) + line : '').join('\n');
const renderers = {
  java({classes, root, rootType, isRootClass, options:{lombok, javaStyle, javaIgnoreUnknown, javaSerializable}}){
    const record = javaStyle === 'record';
    const useLombok = javaStyle === 'lombok' || (!javaStyle && lombok);
    const serial = javaSerializable ? ' implements java.io.Serializable' : '';
    const version = javaSerializable ? 'private static final long serialVersionUID = 1L;' : '';
    const ignore = javaIgnoreUnknown ? '@JsonIgnoreProperties(ignoreUnknown = true)\n' : '';
    const render = ({name, fields}, nested = false) => {
      if(record){
        // The JVM counts the constructor's receiver and gives long and double two slots each.
        const slots = fields.reduce((count, {type}) => count + (type === 'long' || type === 'double' ? 2 : 1), 1);
        if(slots > 255){
          throw new Error(t('数据类 {} 超过 Java Record 的构造器参数上限。请选择普通 POJO 或 Lombok。', name));
        }
        const parameters = fields.map(f => `@JsonProperty(${quote(f.key, 'java')}) ${f.type} ${f.name}`);
        const children = nested ? [] : classes.filter(c => c.name !== root).map(c => render(c, true));
        const body = [version, ...children].filter(Boolean).join('\n\n');
        return `${ignore}public record ${name}(${parameters.length ? '\n' + indent(parameters.join(',\n')) + '\n' : ''})${serial} {\n${indent(body)}\n}`;
      }
      const rows = fields.map(f => `@JsonProperty(${quote(f.key, 'java')})\nprivate ${f.type} ${f.name};`);
      if(version) rows.unshift(version);
      if(!useLombok) for(const f of fields){
        rows.push(`public ${f.type} ${f.getter}() { return ${f.name}; }\npublic void ${f.setter}(${f.type} value) { this.${f.name} = value; }`);
      }
      if(!nested) rows.push(...classes.filter(c => c.name !== root).map(c => render(c, true)));
      const annotations = '@JsonAutoDetect(fieldVisibility = JsonAutoDetect.Visibility.NONE, getterVisibility = JsonAutoDetect.Visibility.NONE, isGetterVisibility = JsonAutoDetect.Visibility.NONE, setterVisibility = JsonAutoDetect.Visibility.NONE)';
      return `${ignore}${annotations}\n${useLombok ? '@lombok.Getter\n@lombok.Setter\n' : ''}public ${nested ? 'static ' : ''}class ${name}${serial} {\n${indent(rows.join('\n\n'))}\n}`;
    };
    let definition;
    if(isRootClass) definition = render(classes.at(-1));
    else{
      const nested = classes.map(c => render(c, true));
      const value = `private final ${rootType} value;\n\n@JsonCreator(mode = JsonCreator.Mode.DELEGATING)\npublic ${root}(${rootType} value) { this.value = value; }\n\n@JsonValue\npublic ${rootType} getValue() { return value; }`;
      const wrapped = record
        ? `@JsonCreator(mode = JsonCreator.Mode.DELEGATING)\npublic ${root} {}\n\n@JsonValue\npublic ${rootType} value() { return value; }`
        : value;
      const declaration = record ? `record ${root}(${rootType} value)` : `class ${root}`;
      definition = `public ${declaration}${serial} {\n${indent([version, wrapped, ...nested].filter(Boolean).join('\n\n'))}\n}`;
    }
    const dates = ['Instant','LocalDate','OffsetDateTime'].filter(name => new RegExp('\\b' + name + '\\b').test(definition));
    const imports = dates.map(name => `import java.time.${name};\n`).join('');
    return `import com.fasterxml.jackson.annotation.*;\nimport java.util.List;\n${definition.includes('BigDecimal') ? 'import java.math.BigDecimal;\n' : ''}${imports}\n${definition}`;
  },
  kotlin({classes, enums, root, rootType, isRootClass, options:{mutable, kotlinRequired, kotlinJackson}}){
    const annotation = kotlinJackson ? '' : '@Serializable\n';
    const fieldAnnotation = kotlinJackson ? '@JsonProperty' : '@SerialName';
    const rows = classes.map(({name, fields}) => !fields.length ? `${annotation}class ${name}`
      : `${annotation}data class ${name}(\n${indent(fields.map(f => `${fieldAnnotation}(${quote(f.key, 'kotlin')}${kotlinJackson && (!f.optional || kotlinRequired) ? ', required = true' : ''}) ${mutable ? 'var' : 'val'} ${f.name}: ${f.type}${f.optional && !kotlinRequired ? ' = null' : ''}`).join(',\n'))}\n)`);
    if(!isRootClass) rows.push(`typealias ${root} = ${rootType}`);
    rows.unshift(...enums.map(({name, members}) => `${annotation}enum class ${name} {\n${indent(members.map(member => `${fieldAnnotation}(${quote(member.value, 'kotlin')}) ${member.name}`).join(',\n'))}\n}`));
    return (kotlinJackson ? 'import com.fasterxml.jackson.annotation.JsonProperty\nimport com.fasterxml.jackson.databind.JsonNode as JsonElement\n\n'
      : 'import kotlinx.serialization.Serializable\nimport kotlinx.serialization.SerialName\nimport kotlinx.serialization.json.JsonElement\n\n') + rows.join('\n\n');
  },
  typescript({classes, root, rootType, isRootClass, options:{typeAlias, readonly, zod}}){
    if(zod){
      const declare = (name, expression) => `export const ${name}Schema = ${expression};\nexport type ${name} = z.infer<typeof ${name}Schema>;`;
      const rows = classes.map(({name, fields}) => declare(name, `z.object({\n${indent(fields.map(f => `[${quote(f.key)}]: ${f.type},`).join('\n'))}\n})${readonly ? '.readonly()' : ''}`));
      if(!isRootClass) rows.push(declare(root, rootType));
      return 'import { z } from "zod";\n\n' + rows.join('\n\n');
    }
    const rows = classes.map(({name, fields}) => `export ${typeAlias ? `type ${name} =` : `interface ${name}`} {\n${indent(fields.map(f => `${readonly ? 'readonly ' : ''}${quote(f.key)}${f.optional ? '?' : ''}: ${f.type};`).join('\n'))}\n}${typeAlias ? ';' : ''}`);
    if(!isRootClass) rows.push(`export type ${root} = ${rootType};`);
    return rows.join('\n\n');
  },
  csharp({classes, enums, root, rootType, isRootClass, options:{csharpRecord, csharpRequired, csharpNewtonsoft}}){
    const rows = classes.map(({name, fields}) => `public sealed ${csharpRecord ? 'record' : 'class'} ${name}\n{\n${indent(fields.map(f => {
      const required = csharpRequired && !f.optional && !f.nullable;
      const attribute = csharpNewtonsoft ? `[JsonProperty(${quote(f.key)}${required ? ', Required = Required.Always' : ''})]`
        : `[JsonPropertyName(${quote(f.key)})]${required ? '\n[JsonRequired]' : ''}`;
      return `${attribute}\npublic ${f.type} ${f.name} { get; ${csharpRecord ? 'init' : 'set'}; }${f.type.endsWith('?') ? '' : ' = default!;'}`;
    }).join('\n\n'))}\n}`);
    if(!isRootClass){
      const methods = csharpNewtonsoft
        ? `public override ${root} ReadJson(JsonReader reader, Type objectType, ${root} existingValue, bool hasExistingValue, JsonSerializer serializer)\n    => new(serializer.Deserialize<${rootType}>(reader)!);\n\npublic override void WriteJson(JsonWriter writer, ${root} value, JsonSerializer serializer)\n    => serializer.Serialize(writer, value.Value);`
        : `public override ${root} Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)\n    => new(JsonSerializer.Deserialize<${rootType}>(ref reader, options)!);\n\npublic override void Write(Utf8JsonWriter writer, ${root} value, JsonSerializerOptions options)\n    => JsonSerializer.Serialize(writer, value.Value, options);`;
      rows.push(`[JsonConverter(typeof(${root}.Converter))]\npublic readonly record struct ${root}(${rootType} Value)\n{\n    public sealed class Converter : JsonConverter<${root}>\n    {\n${indent(methods, 8)}\n    }\n}`);
    }
    rows.unshift(...enums.map(({name, members}) => {
      const converter = csharpNewtonsoft ? 'Newtonsoft.Json.Converters.StringEnumConverter' : 'JsonStringEnumConverter';
      const values = members.map(member => `${csharpNewtonsoft ? '[System.Runtime.Serialization.EnumMember(Value = ' : '[JsonStringEnumMemberName('}${quote(member.value)})]\n${member.name},`);
      return `[JsonConverter(typeof(${converter}))]\npublic enum ${name}\n{\n${indent(values.join('\n'))}\n}`;
    }));
    return '#nullable enable\nusing System;\nusing System.Collections.Generic;\n' + (csharpNewtonsoft
      ? 'using Newtonsoft.Json;\nusing JsonElement = Newtonsoft.Json.Linq.JToken;\n\n'
      : 'using System.Text.Json;\nusing System.Text.Json.Serialization;\n\n') + rows.join('\n\n');
  },
  python({classes, enums, root, rootType, isRootClass, options:{pythonDataclass, pythonStrict, pythonAliases, pythonFuture}}){
    const rows = classes.map(({name, fields}) => {
      if(pythonDataclass) return `@dataclass(kw_only=True)\nclass ${name}:\n${fields.length ? fields.map(f => `    ${f.name}: ${f.type} = field(${f.optional ? 'default=None, ' : ''}metadata={"json_key": ${quote(f.key)}})`).join('\n') : '    pass'}`;
      const config = `populate_by_name=True${pythonStrict ? ', extra="forbid"' : ''}${pythonAliases ? ', serialize_by_alias=True' : ''}`;
      return `class ${name}(BaseModel):\n    model_config = ConfigDict(${config})\n${fields.map(f => `    ${f.name}: ${f.type} = Field(${f.optional ? 'default=None, ' : ''}alias=${quote(f.key)})`).join('\n')}`;
    });
    if(!isRootClass) rows.push(pythonDataclass ? `${root}: TypeAlias = ${rootType}` : `class ${root}(RootModel[${rootType}]):\n    pass`);
    rows.unshift(...enums.map(({name, members}) => `class ${name}(str, Enum):\n${indent(members.map(member => `${member.name} = ${quote(member.value)}`).join('\n'))}`));
    const imports = pythonDataclass ? 'from dataclasses import dataclass, field\nfrom typing import Any, TypeAlias\n\n\n'
      : 'from typing import Any\n\nfrom pydantic import BaseModel, ConfigDict, Field, RootModel\n\n\n';
    return (pythonFuture ? 'from __future__ import annotations\n\n' : '') + (enums.length ? 'from enum import Enum\n' : '') + imports + rows.join('\n\n\n');
  },
  go({classes, enums, root, rootType, isRootClass, usesExactNumber, options:{goOmit, goPackage, goYaml, goDb, goValidate, goMapstructure}}){
    let needsJSON = usesExactNumber;
    const rows = classes.map(({name, fields}) => {
      const tagged = fields.every(f => f.key !== '-' && /^[A-Za-z0-9_.: -]+$/.test(f.key));
      const members = fields.map(f => {
        const tags = [];
        if(tagged) tags.push('json:' + quote(f.key + (goOmit && f.optional ? ',omitempty' : ''), 'go'));
        for(const [enabled, key] of [[goYaml,'yaml'], [goDb,'db'], [goMapstructure,'mapstructure']]){
          if(enabled && f.key !== '-' && /^[A-Za-z0-9_.: -]+$/.test(f.key)) tags.push(key + ':' + quote(f.key, 'go'));
        }
        if(goValidate && !f.optional && !f.nullable) tags.push('validate:"required"');
        return `${f.name} ${f.type}${tags.length ? ' `' + tags.join(' ') + '`' : ''}`;
      });
      const body = `type ${name} struct {\n${members.map(member => '\t' + member).join('\n')}\n}`;
      if(tagged) return body;
      needsJSON = true;
      const values = fields.filter(f => !goOmit || !f.optional).map(f => `\t\t${quote(f.key, 'go')}: value.${f.name},`).join('\n');
      const optionalValues = goOmit ? fields.filter(f => f.optional).map(f => `\tif value.${f.name} != nil { fields[${quote(f.key, 'go')}] = value.${f.name} }\n`).join('') : '';
      const reads = fields.map(f => `\tif raw, ok := fields[${quote(f.key, 'go')}]; ok {\n\t\tif err := json.Unmarshal(raw, &value.${f.name}); err != nil {\n\t\t\treturn err\n\t\t}\n\t}`).join('\n');
      return `${body}\n\nfunc (value ${name}) MarshalJSON() ([]byte, error) {\n\tfields := map[string]any{\n${values}\n\t}\n${optionalValues}\treturn json.Marshal(fields)\n}\n\nfunc (value *${name}) UnmarshalJSON(data []byte) error {\n\tvar fields map[string]json.RawMessage\n\tif err := json.Unmarshal(data, &fields); err != nil {\n\t\treturn err\n\t}\n${reads}\n\treturn nil\n}`;
    });
    if(!isRootClass) rows.push(`type ${root} = ${rootType}`);
    if(usesExactNumber) rows.unshift(`type ExactNumber string\n\nfunc (value *ExactNumber) UnmarshalJSON(data []byte) error {\n\tvar number json.Number\n\tif err := json.Unmarshal(data, &number); err != nil {\n\t\treturn err\n\t}\n\t*value = ExactNumber(number)\n\treturn nil\n}\n\nfunc (value ExactNumber) MarshalJSON() ([]byte, error) {\n\treturn json.Marshal(string(value))\n}`);
    rows.unshift(...enums.map(({name, members}) => `type ${name} string\n\nconst (\n${members.map(member => `\t${name}_${member.name} ${name} = ${quote(member.value, 'go')}`).join('\n')}\n)`));
    const body = rows.join('\n\n');
    const needsTime = rootType.includes('time.Time') ||
      classes.some(({fields}) => fields.some(({type}) => type.includes('time.Time')));
    const imports = [needsJSON && 'import "encoding/json"\n', needsTime && 'import "time"\n'].filter(Boolean).join('');
    return `package ${validGoPackage(goPackage) ? goPackage : 'models'}\n\n` + (imports ? imports + '\n' : '') + body;
  },
  rust({classes, enums, root, rootType, isRootClass, options:{rustNaming, rustOmit, rustDeny, rustDefault, rustPartialEq, rustHash, timeTypes}}){
    const deriveHash = rustHash && rustCanHash(classes);
    const defaultDerive = rustDefault && !timeTypes;
    const derives = ['Debug','Clone','Serialize','Deserialize', rustPartialEq && 'PartialEq', defaultDerive && 'Default', deriveHash && 'Hash'].filter(Boolean);
    const container = [rustDeny && 'deny_unknown_fields', ['camelCase','snake_case','kebab-case'].includes(rustNaming) && `rename_all = "${rustNaming}"`].filter(Boolean);
    const rows = classes.map(({name, fields}) => `#[derive(${derives.join(', ')})]\n${container.length ? '#[serde(' + container.join(', ') + ')]\n' : ''}pub struct ${name} {\n${indent(fields.map(f => {
      const renamed = rustNaming === 'camelCase' ? f.name.replace(/_([a-z0-9])/g, (_, char) => char.toUpperCase())
        : rustNaming === 'kebab-case' ? f.name.replaceAll('_', '-') : f.name;
      const attrs = [(!rustNaming || rustNaming === 'original' || renamed !== f.key) && `rename = ${quote(f.key, 'rust')}`,
        f.optional && 'default', rustOmit && f.optional && 'skip_serializing_if = "Option::is_none"'].filter(Boolean);
      return `${attrs.length ? '#[serde(' + attrs.join(', ') + ')]\n' : ''}pub ${f.name}: ${f.type},`;
    }).join('\n'))}\n}`);
    if(!isRootClass) rows.push(`pub type ${root} = ${rootType};`);
    rows.unshift(...enums.map(({name, members}) => `#[derive(${derives.join(', ')})]\npub enum ${name} {\n${indent(members.map((member, index) => `${index === 0 && defaultDerive ? '#[default]\n' : ''}#[serde(rename = ${quote(member.value, 'rust')})]\n${member.name},`).join('\n'))}\n}`));
    return 'use serde::{Deserialize, Serialize};\nuse serde_json::Value;\n\n' + rows.join('\n\n');
  }
};
