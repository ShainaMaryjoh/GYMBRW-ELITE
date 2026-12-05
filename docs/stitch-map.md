# Stitch reference map

The desktop and mobile archives contain HTML, styles and inline asset references. Each route uses shared React navigation, form controls, panels, dialogs and rank badges. The export’s sample records were replaced with API results.

| Stitch export group | React route or view |
| --- | --- |
| 09.01 Landing, 09.02 Create Account, 09.03 Sign In | `/`, `/signup`, `/signin`. Recovery is at `/forgot-password` and `/reset-password`. |
| 01.01 Today | `/today`, workout hero, weekly progress, recovery and the daily quest. |
| 03.01 Plan and Routine Editor | `/plan`, weekly schedule, editable templates and rescheduling. `/assessment` and `/profile` supply training preferences and goals. |
| 04.01 Active Workout, 04.02 Exercise Substitution, 04.03 Summary | `/workouts/:id`, substitution dialog and `/workouts/:id/summary`. |
| 05.01 Calendar and Inspector, 05.02 Photo Comparison | `/calendar`, desktop inspector, phone bottom sheet and two-date comparison. |
| 06.01 Progress Analytics | `/progress`, date-range charts, strength trends, month comparison and milestone card. |
| 07.01 Muscle Explorer, 07.02 Exercise Detail, 07.03 Scan, 07.04 Equipment | `/exercises`, detail dialog, `/exercises/scan` and `/exercises/equipment/:code`. |
| 08.01 Quests and Ranks, 08.02 Reviewer, 08.03 Notifications and Settings | `/quests`, `/leaderboards`, `/reviews`, `/notifications` and `/settings`. |

## Assets

- `frontend/public/logo.png` is the inline PNG from 09.01 Landing Desktop. It also brands the QR sticker.
- `frontend/public/anatomy.png` is the front anatomy illustration embedded in 07.01 Muscle Explorer Mobile. Today and Exercises render the two supplied `GYMBRW_Muscle_Hologram_*.png` files directly. The SVG overlays are traced in the same 1024 × 1536 coordinates and use the muscle codes returned by the Spring recovery API.
- The Google-hosted 01.01 Today hero workout image and the 07.01 Mobile `anatomy-img` runtime sources returned HTML when fetched. The hero uses CSS. The other anatomy URLs in 01.01 Today (`rec-body-img` and `rec-body-img-d`) and 07.01 Desktop are remote reference images.
- The exported calendar sample check-in photos, Today member avatar, and quests podium headshots are remote sample images. The app displays uploaded member photos or initials and each member’s own private check-ins.
