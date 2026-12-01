export interface MovementZone { readonly id:string; readonly capacity:number; readonly occupantIds:readonly string[]; }
export interface ZoneConnection { readonly fromZoneId:string; readonly toZoneId:string; readonly traversalCost:number; readonly blocked?:boolean; readonly difficultFooting?:boolean; readonly requiredCapabilityTags?:readonly string[]; }
export interface OpportunityThreat {
 readonly entityId:string; readonly hostile:boolean; readonly canSee:boolean; readonly canReach:boolean;
 readonly reactionAvailable:boolean; readonly initiativeOrder:number;
}
export interface MovementInput {
 readonly actorId:string; readonly fromZoneId:string; readonly pathZoneIds:readonly string[];
 readonly zones:readonly MovementZone[]; readonly connections:readonly ZoneConnection[];
 readonly movementAvailable:number; readonly capabilityTags:readonly string[];
 readonly voluntary:boolean; readonly forced?:boolean; readonly teleport?:boolean;
 readonly disengagedUntilTurnEnd?:boolean; readonly isEngaged:boolean;
 readonly threats?:readonly OpportunityThreat[];
}
export interface MovementPlan {
 readonly actorId:string; readonly fromZoneId:string; readonly toZoneId:string; readonly pathZoneIds:readonly string[];
 readonly movementCost:number; readonly opportunityAttackCandidates:readonly string[];
 readonly requiresInterruptResolution:boolean;
}
export interface MovementInterruptResolution { readonly entityId:string; readonly incapacitatedMover:boolean; readonly restrainedMover:boolean; }
export interface MovementCommitResult { readonly moved:boolean; readonly finalZoneId:string; readonly remainingMovement:number; readonly cancelledByInterrupt:boolean; }
function id(value:string,name:string):void { if(typeof value!=="string"||!value.trim()||value.length>128)throw new TypeError(name+" must be a non-empty identifier"); }
function int(value:number,name:string,min=0):void { if(!Number.isSafeInteger(value)||value<min)throw new RangeError(name+" must be a safe integer >= "+min); }
/** Validate the complete path and budget before any occupancy change is committed. */
export function planMovement(input:MovementInput):MovementPlan {
 id(input.actorId,"actorId");id(input.fromZoneId,"fromZoneId");int(input.movementAvailable,"movementAvailable");
 if(!Array.isArray(input.pathZoneIds)||input.pathZoneIds.length===0)throw new TypeError("pathZoneIds must contain at least the destination zone");
 const zones=new Map(input.zones.map(z=>[z.id,z]));const from=zones.get(input.fromZoneId);
 if(!from||!from.occupantIds.includes(input.actorId))throw new Error("Actor must occupy the declared origin zone");
 const path=[...input.pathZoneIds];if(path.some(x=>typeof x!=="string"||!x.trim())||path.includes(input.fromZoneId))throw new Error("Movement path must contain valid zones and must not revisit its origin");
 const connections=new Map(input.connections.map(c=>[c.fromZoneId+"\u0000"+c.toZoneId,c]));
 const tags=new Set(input.capabilityTags);let previous=input.fromZoneId,cost=0;
 for(const next of path){
  const zone=zones.get(next);if(!zone)throw new Error("Movement path references unknown zone "+next);
  const edge=connections.get(previous+"\u0000"+next);if(!edge)throw new Error("Movement path contains a non-connected transition "+previous+" -> "+next);
  if(edge.blocked)throw new Error("Movement path contains a blocked connection");
  int(edge.traversalCost,"traversalCost",1);
  if((edge.requiredCapabilityTags??[]).some(tag=>!tags.has(tag)))throw new Error("Actor lacks a required traversal capability");
  cost+=edge.traversalCost*(edge.difficultFooting?2:1);if(!Number.isSafeInteger(cost))throw new RangeError("movement cost exceeds safe integer range");
  previous=next;
 }
 if(cost>input.movementAvailable)throw new Error("Movement path exceeds remaining movement budget");
 const destination=zones.get(path[path.length-1]!)!;
 const occupants=destination.occupantIds.filter(x=>x!==input.actorId);
 if(occupants.length>=destination.capacity)throw new Error("Destination zone capacity is full");
 const canTrigger=input.voluntary&&!input.forced&&!input.teleport&&!input.disengagedUntilTurnEnd&&input.isEngaged&&path[path.length-1]!==input.fromZoneId;
 const candidates=canTrigger?(input.threats??[]).filter(t=>t.entityId!==input.actorId&&t.hostile&&t.canSee&&t.canReach&&t.reactionAvailable).sort((a,b)=>a.initiativeOrder-b.initiativeOrder||a.entityId.localeCompare(b.entityId)).map(t=>t.entityId):[];
 if(new Set(candidates).size!==candidates.length)throw new TypeError("Opportunity threat entity IDs must be unique");
 return Object.freeze({actorId:input.actorId,fromZoneId:input.fromZoneId,toZoneId:path[path.length-1]!,pathZoneIds:Object.freeze(path),movementCost:cost,opportunityAttackCandidates:Object.freeze(candidates),requiresInterruptResolution:candidates.length>0});
}
/** Complete the move only after the interrupt window has resolved. */
export function commitMovement(plan:MovementPlan,movementAvailable:number,resolutions:readonly MovementInterruptResolution[]=[]):MovementCommitResult {
 int(movementAvailable,"movementAvailable");if(plan.movementCost>movementAvailable)throw new Error("Movement budget changed before commit");
 const required=new Set(plan.opportunityAttackCandidates);
 if(resolutions.some(r=>!required.has(r.entityId))||new Set(resolutions.map(r=>r.entityId)).size!==resolutions.length||resolutions.length!==required.size)throw new Error("Interrupt resolutions must exactly match all planned candidates");
 const cancelled=resolutions.some(r=>r.incapacitatedMover||r.restrainedMover);
 return Object.freeze({moved:!cancelled,finalZoneId:cancelled?plan.fromZoneId:plan.toZoneId,remainingMovement:cancelled?movementAvailable:movementAvailable-plan.movementCost,cancelledByInterrupt:cancelled});
}
