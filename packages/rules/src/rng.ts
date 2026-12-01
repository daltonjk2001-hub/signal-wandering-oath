/** Versioned, deterministic xoshiro256** stream. Seed creation/commitment is owned by campaign setup. */
export const RNG_ALGORITHM = "xoshiro256ss.v1" as const;
const MASK = (1n << 64n) - 1n;
const UINT32_RANGE = 0x1_0000_0000;
export interface RngState {
  readonly algorithm: typeof RNG_ALGORITHM;
  readonly seedHex: string;
  readonly commitmentHash: string;
  readonly rngEpoch: number;
  /** Number of 64-bit PRNG outputs consumed, including rejected bounded-sampling values. */
  readonly drawIndex: number;
  readonly words: readonly [string, string, string, string];
}
export interface RngDraw { readonly value: number; readonly state: RngState; readonly streamIndexStart: number; readonly streamIndexEnd: number; }
function assertInteger(value:number,min:number,name:string):void { if(!Number.isSafeInteger(value)||value<min) throw new RangeError(name+" must be a safe integer >= "+min); }
function hexWord(value:bigint):string { return value.toString(16).padStart(16,"0"); }
function parseWord(value:string):bigint { return BigInt("0x"+value); }
function rotl(x:bigint,k:bigint):bigint { return ((x<<k)|(x>>(64n-k)))&MASK; }
function freezeState(state:RngState):RngState { return Object.freeze({...state,words:Object.freeze([...state.words]) as unknown as readonly [string,string,string,string]}); }
export function createRngState(seedHex:string,commitmentHash:string,rngEpoch=0):RngState {
  if(!/^[0-9a-f]{64}$/iu.test(seedHex)) throw new TypeError("seedHex must contain exactly 256 bits as 64 hexadecimal characters");
  if(!/^[0-9a-f]{64}$/iu.test(commitmentHash)) throw new TypeError("commitmentHash must be a 256-bit hexadecimal digest");
  assertInteger(rngEpoch,0,"rngEpoch");
  const words=[0,1,2,3].map(i=>seedHex.slice(i*16,(i+1)*16).toLowerCase()) as [string,string,string,string];
  if(words.every(w=>parseWord(w)===0n)) throw new RangeError("The all-zero xoshiro state is invalid");
  return freezeState({algorithm:RNG_ALGORITHM,seedHex:seedHex.toLowerCase(),commitmentHash:commitmentHash.toLowerCase(),rngEpoch,drawIndex:0,words});
}

/** Restore a previously serialized stream state without silently resetting its PRNG words. */
export function restoreRngState(value:RngState):RngState {
  if(value.algorithm!==RNG_ALGORITHM) throw new TypeError("Unsupported RNG algorithm");
  if(!/^[0-9a-f]{64}$/iu.test(value.seedHex)||!/^[0-9a-f]{64}$/iu.test(value.commitmentHash)) throw new TypeError("Malformed RNG seed or commitment");
  assertInteger(value.rngEpoch,0,"rngEpoch");assertInteger(value.drawIndex,0,"drawIndex");
  if(!Array.isArray(value.words)||value.words.length!==4||value.words.some(w=>typeof w!=="string"||!/^[0-9a-f]{16}$/iu.test(w))) throw new TypeError("RNG state must contain four 64-bit hexadecimal words");
  if(value.words.every(w=>parseWord(w)===0n)) throw new RangeError("The all-zero xoshiro state is invalid");
  return freezeState({...value,seedHex:value.seedHex.toLowerCase(),commitmentHash:value.commitmentHash.toLowerCase(),words:value.words.map(w=>w.toLowerCase()) as [string,string,string,string]});
}
function nextWord(state:RngState):{word:bigint;state:RngState} {
  if(state.algorithm!==RNG_ALGORITHM) throw new TypeError("Unsupported RNG algorithm");
  const s0=parseWord(state.words[0]),s1=parseWord(state.words[1]),s2=parseWord(state.words[2]),s3=parseWord(state.words[3]);
  const result=(rotl((s1*5n)&MASK,7n)*9n)&MASK;
  const t=(s1<<17n)&MASK;
  const n0=(s0^s3)&MASK, n1=(s1^s2)&MASK, n2=(s2^s0)&MASK, n3=(s3^s1)&MASK;
  const w1=(n1^n0)&MASK, w2=(n2^t)&MASK, w3=rotl(n3,45n);
  const next=freezeState({...state,drawIndex:state.drawIndex+1,words:[hexWord(n0),hexWord(w1),hexWord(w2),hexWord(w3)]});
  return {word:result,state:next};
}
export function nextUint32(state:RngState):RngDraw {
  const start=state.drawIndex, next=nextWord(state);
  return Object.freeze({value:Number(next.word&0xffff_ffffn),state:next.state,streamIndexStart:start,streamIndexEnd:next.state.drawIndex});
}
/** Unbiased integer sampling using rejection, with every consumed PRNG output accounted for. */
export function rollDie(state:RngState,sides:number):RngDraw {
  assertInteger(sides,2,"sides");
  if(sides>UINT32_RANGE) throw new RangeError("sides cannot exceed the 32-bit sampling range");
  const start=state.drawIndex, threshold=UINT32_RANGE%sides;
  let current=state;
  for(let attempt=0;attempt<1024;attempt++){
    const draw=nextUint32(current); current=draw.state;
    if(draw.value>=threshold) return Object.freeze({value:(draw.value%sides)+1,state:current,streamIndexStart:start,streamIndexEnd:current.drawIndex});
  }
  throw new Error("Bounded random sampling exceeded its rejection safety limit");
}
