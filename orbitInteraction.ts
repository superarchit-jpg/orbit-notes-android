import {requireOptionalNativeModule} from 'expo';

const interaction=requireOptionalNativeModule<{
  confirmReorder:()=>Promise<void>;
  usesHigherContrast:()=>Promise<boolean>;
}>('OrbitInteraction');

export function confirmReorder(){
  interaction?.confirmReorder().catch(()=>{});
}

export async function usesHigherContrast(){
  return await interaction?.usesHigherContrast?.().catch(()=>false)??false;
}
