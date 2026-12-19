/** Host-only capabilities. Values describe shared gameplay, never a private phone projection. */
export type TableAction=Readonly<{id:string;label:string;room?:string;confirm?:boolean}>;
export type TableUnit=Readonly<{slot:string;player:string;name:string;room:string;actions:readonly TableAction[]}>;
export type TableGroup=Readonly<{player:string;name:string;actions:readonly TableAction[]}>;
export type TableLaunch=Readonly<{player:string;slots:readonly {id:string;label:string;portrait:number}[];capacity:number;medical:number;canDecline:boolean}>;
export type TableControls=Readonly<{commander?:{player:string;name:string};route?:{player:string;name:string};launch?:TableLaunch;units:readonly TableUnit[];groups:readonly TableGroup[]}>;
