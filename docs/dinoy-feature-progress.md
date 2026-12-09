# DINOY feature progress checkpoint

This checkpoint records what was present on `main` at [`fd43a6e`](https://github.com/ShainaMaryjoh/GYMBRW-ELITE/commit/fd43a6ed11b6fc2ce9ed9e29e669e5299a1b3513). It documents existing code; it does not reintroduce or reattribute any implementation.

| Feature | What was already present |
| --- | --- |
| `WorkoutPlan` | Reusable routines with ordered exercises. See [Planning.java](../backend/src/main/java/com/gymbrw/elite/Planning.java). |
| `WorkoutSession` | Scheduled sessions with their own copy of the routine's exercise list. See [Planning.java](../backend/src/main/java/com/gymbrw/elite/Planning.java). |
| `WorkoutRecord` | Start, log, complete, and edit a workout and its sets. See [Workouts.java](../backend/src/main/java/com/gymbrw/elite/Workouts.java). |
| `Exercise` | An exercise catalog with equipment and muscle mappings. See [the training schema](../backend/src/main/resources/db/migration/V1__training_schema.sql). |
| `PersonalRecord` | Records calculated from completed workout sets and rebuilt after edits or deletions. See [Workouts.java](../backend/src/main/java/com/gymbrw/elite/Workouts.java). |
| `Equipment` | A machine catalog and equipment-code lookup. See [Catalog.java](../backend/src/main/java/com/gymbrw/elite/Catalog.java). |
| `EquipmentQRCode` | Camera QR scanning and manual code entry lead to the same equipment lookup. See [exercises.jsx](../frontend/src/exercises.jsx). Physical-device scanning was not verified as part of this checkpoint. |

`GymAttendance` and `FacialRecognitionRecord` were not found at this revision. Existing check-ins cover measurements and progress photos, not gym visits or face matching. This checkpoint is based on code inspection, not a test run.
