import { withinWindow } from '../invitationWindow.js';
import { env } from '../../config/env.js';

// Both admission paths count the owner. Trips without an invitation retain the global limit.
export function seatAvailable(fellowship = false) {
  return {
    $expr: { $and: [...(fellowship ? [withinWindow()] : []), {
      $lt: [
        { $size: { $ifNull: ['$members', []] } },
        { $min: [env.TRIP_MAX_MEMBERS, { $ifNull: ['$fellowship.capacity', env.TRIP_MAX_MEMBERS] }] },
      ],
    }] },
  };
}
