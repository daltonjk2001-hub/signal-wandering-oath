export type TurnCost="action"|"bonus"|"movement"|"free-interaction"|"reaction"|"free";
export interface TurnBudget {
 readonly encounterId:string; readonly actorId:string; readonly turnId:string; readonly round:number;
 readonly phase:"active"|"ended"; readonly actionAvailable:boolean; readonly bonusActionAvailable:boolean;
 readonly movementRemaining:number; readonly freeInteractionAvailable:boolean; readonly reactionAvailable:boolean;
 readonly noOpportunityAttacksUntilTurnEnd:boolean;
}
export interface StartTurnInput {
 readonly encounterId:string; readonly actorId:string; readonly turnId:string; readonly round:number;
 readonly movementSpeed:number; readonly canAct:boolean; readonly bonusActionPermitted:boolean;
}
function positiveId(value:string,name:string):void { if(typeof value!=="string"||!value.trim()||value.length>128)throw new TypeError(name+" must be a non-empty identifier"); }
function nonnegative(value:number,name:string):void { if(!Number.isSafeInteger(value)||value<0)throw new RangeError(name+" must be a non-negative safe integer"); }
/** Allocate a fresh turn budget; start-of-turn resets are explicit and deterministic. */
export function startTurn(input:StartTurnInput):TurnBudget {
 for(const [v,n] of [[input.encounterId,"encounterId"],[input.actorId,"actorId"],[input.turnId,"turnId"]] as const)positiveId(v,n);
 nonnegative(input.round,"round");nonnegative(input.movementSpeed,"movementSpeed");
 return Object.freeze({encounterId:input.encounterId,actorId:input.actorId,turnId:input.turnId,round:input.round,phase:"active",actionAvailable:input.canAct,bonusActionAvailable:input.canAct&&input.bonusActionPermitted,movementRemaining:input.canAct?input.movementSpeed:0,freeInteractionAvailable:input.canAct,reactionAvailable:input.canAct,noOpportunityAttacksUntilTurnEnd:false});
}
export function spendTurnCost(budget:TurnBudget,cost:TurnCost,amount=0):TurnBudget {
 if(budget.phase!=="active")throw new Error("Turn is not active");
 if(cost==="free")return budget;
 if(cost==="action"){if(!budget.actionAvailable)throw new Error("Action already spent");return Object.freeze({...budget,actionAvailable:false});}
 if(cost==="bonus"){if(!budget.bonusActionAvailable)throw new Error("No bonus action is available");return Object.freeze({...budget,bonusActionAvailable:false});}
 if(cost==="reaction"){if(!budget.reactionAvailable)throw new Error("Reaction already spent");return Object.freeze({...budget,reactionAvailable:false});}
 if(cost==="free-interaction"){if(!budget.freeInteractionAvailable)throw new Error("Free object interaction already spent");return Object.freeze({...budget,freeInteractionAvailable:false});}
 nonnegative(amount,"movement cost");if(amount===0)throw new RangeError("movement cost must be positive");
 if(amount>budget.movementRemaining)throw new Error("Insufficient movement remaining");
 return Object.freeze({...budget,movementRemaining:budget.movementRemaining-amount});
}
export function grantDisengageProtection(budget:TurnBudget):TurnBudget {
 if(budget.phase!=="active")throw new Error("Turn is not active");
 if(!budget.actionAvailable)throw new Error("Disengage action is unavailable");
 return Object.freeze({...budget,actionAvailable:false,noOpportunityAttacksUntilTurnEnd:true});
}
export function endTurn(budget:TurnBudget):TurnBudget {
 if(budget.phase!=="active")throw new Error("Turn is not active");
 return Object.freeze({...budget,phase:"ended",movementRemaining:0,noOpportunityAttacksUntilTurnEnd:false});
}
