import { Check, CircleAlert, Clock3, Minus } from 'lucide-react';

export const RECOVERY_STATUS = {
  Ready: { id: 'ready', label: 'Ready', color: '#2BEB71', Icon: Check },
  Recovering: { id: 'recovering', label: 'Recovering', color: '#A855FF', Icon: Clock3 },
  Fatigued: { id: 'fatigued', label: 'Fatigued', color: '#FF414D', Icon: CircleAlert, hatched: true },
  'No Recent Data': { id: 'no-data', label: 'No Recent Data', color: '#949CAB', Icon: Minus },
};

export function getRecoveryStatus(status) {
  return Object.hasOwn(RECOVERY_STATUS, status) ? RECOVERY_STATUS[status] : RECOVERY_STATUS['No Recent Data'];
}
