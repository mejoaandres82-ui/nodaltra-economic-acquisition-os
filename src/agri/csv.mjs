export function detectDelimiter(text) {
  const firstLine=String(text??"").split(/\r?\n/,1)[0]||"";
  const candidates=[",",";","\t","|"];
  let best=",",bestCount=-1;
  for (const delimiter of candidates) {
    let quoted=false,count=0;
    for (let i=0;i<firstLine.length;i++) {
      const ch=firstLine[i];
      if (ch==='"') {
        if (quoted && firstLine[i+1]==='"') i++;
        else quoted=!quoted;
      } else if (ch===delimiter && !quoted) count++;
    }
    if (count>bestCount) { best=delimiter; bestCount=count; }
  }
  return best;
}

export function parseDelimited(text,delimiter=detectDelimiter(text)) {
  const rows=[];
  let row=[],field="",quoted=false;
  const source=String(text??"").replace(/^\uFEFF/,"");
  for (let i=0;i<source.length;i++) {
    const ch=source[i];
    if (quoted) {
      if (ch==='"' && source[i+1]==='"') { field+='"'; i++; }
      else if (ch==='"') quoted=false;
      else field+=ch;
      continue;
    }
    if (ch==='"' && field.length===0) { quoted=true; continue; }
    if (ch===delimiter) { row.push(field); field=""; continue; }
    if (ch==="\n" || ch==="\r") {
      if (ch==="\r" && source[i+1]==="\n") i++;
      row.push(field); field="";
      if (row.some(cell=>cell.trim()!=="")) rows.push(row);
      row=[];
      continue;
    }
    field+=ch;
  }
  if (quoted) throw new Error("CSV ended inside a quoted field.");
  if (field.length>0 || row.length>0) {
    row.push(field);
    if (row.some(cell=>cell.trim()!=="")) rows.push(row);
  }
  return rows;
}

export function rowsToObjects(rows) {
  if (!rows.length) return {headers:[],records:[]};
  const headers=rows[0].map((value,index)=>String(value??"").trim()||"column_"+(index+1));
  const records=rows.slice(1).map((values,index)=>{
    const record={};
    for (let i=0;i<headers.length;i++) record[headers[i]]=String(values[i]??"").trim();
    return {...record,__rowNumber:index+2};
  });
  return {headers,records};
}

export function parseLocaleNumber(value,{decimalSeparator=".",thousandsSeparator=decimalSeparator===","?".":","}={}) {
  const raw=String(value??"").trim();
  if (!raw) return null;
  if (typeof decimalSeparator!=="string" || decimalSeparator.length!==1 ||
      (thousandsSeparator!==null && (typeof thousandsSeparator!=="string" || thousandsSeparator.length!==1 || thousandsSeparator===decimalSeparator))) {
    throw new Error("Invalid numeric separator configuration.");
  }
  const compact=raw.replace(/[\s\u00a0]/g,"");
  const sign=compact.startsWith("-")?"-":compact.startsWith("+")?"+":"";
  const unsigned=sign?compact.slice(1):compact;
  if (!unsigned) throw new Error("Invalid numeric value: "+raw);
  const decimalParts=unsigned.split(decimalSeparator);
  if (decimalParts.length>2) throw new Error("Invalid numeric value: "+raw);
  const integerPart=decimalParts[0];
  const fraction=decimalParts.length===2?decimalParts[1]:null;
  if (fraction!==null && !/^\d+$/.test(fraction)) throw new Error("Invalid numeric value: "+raw);
  let integerDigits=integerPart;
  if (thousandsSeparator && integerPart.includes(thousandsSeparator)) {
    const groups=integerPart.split(thousandsSeparator);
    if (!/^\d{1,3}$/.test(groups[0]) || groups.slice(1).some(group=>!/^\d{3}$/.test(group))) {
      throw new Error("Invalid numeric value: "+raw);
    }
    integerDigits=groups.join("");
  } else if (!/^\d+$/.test(integerPart)) {
    throw new Error("Invalid numeric value: "+raw);
  }
  const normalized=sign+integerDigits+(fraction===null?"":"."+fraction);
  const number=Number(normalized);
  if (!Number.isFinite(number)) throw new Error("Non-finite numeric value: "+raw);
  return number;
}
