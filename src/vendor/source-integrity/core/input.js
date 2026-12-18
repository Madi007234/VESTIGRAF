export class InputError extends Error {}
export function str(v,name,max=24000){if(typeof v!=='string'||!v.trim()||v.length>max)throw new InputError(name+' must be nonempty text (max '+max+' characters).');return v.trim()}
export function arr(v,name,max=300){if(!Array.isArray(v)||!v.length||v.length>max)throw new InputError(name+' must contain 1–'+max+' items.');return v}
export function num(v,name,min=0,max=1e10){if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)throw new InputError(name+' is outside the supported range.');return v}
export function obj(v,name='input'){if(!v||Array.isArray(v)||typeof v!=='object')throw new InputError(name+' must be an object.');return v}
export const round=v=>Math.round((v+Number.EPSILON)*100)/100
export const tokens=s=>(s.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}]+/gu)||[])
export const summary=(headline,metrics,findings,note)=>({headline,metrics,findings,note})
