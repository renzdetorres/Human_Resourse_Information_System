# Roles, Menus and Route Guards

Three roles for the MVP: **HR Admin**, **Supervisor**, **Employee**. A System Admin role may come later; in the MVP the HR Admin manages accounts.

## Permission matrix (from PLAN.md)

| Area | HR Admin | Supervisor | Employee |
| --- | --- | --- | --- |
| Dashboard | Full HR overview | Team overview | Own summary |
| Applicants | Create, edit, convert | No access | No access |
| Employees | Create, edit, change status | View own team | View own profile |
| Departments, positions, types | Manage | View | No access |
| Leave requests | View all, approve, reject | Approve/reject own team | File and cancel own |
| Leave balances | Assign credits, adjust | View team | View own |
| Audit trail | View only | No access | No access |
| Reports | All | Team reports | No access |

## Sidebar per role

```
HR Admin               Supervisor             Employee
--------------------   --------------------   --------------------
OVERVIEW               OVERVIEW               OVERVIEW
 Dashboard              Dashboard              Dashboard
PEOPLE                 PEOPLE                 PEOPLE
 Applicants             My Team                My Profile
 Employees
TIME OFF               TIME OFF               TIME OFF
 Leave Requests         Leave Requests         Leave Requests
 Leave Calendar         Leave Calendar         Leave Calendar
 Leave Balances
ADMINISTRATION         ADMINISTRATION
 Reports                Reports
 Audit Trail
 Setup
 User Access
--------------------   --------------------   --------------------
ROADMAP                ROADMAP                ROADMAP
 Attendance  Phase 2    Attendance  Phase 2    Attendance  Phase 2
 Onboarding  Phase 3    Onboarding  Phase 3    Onboarding  Phase 3
```

Roadmap items are greyed out and not clickable. The sidebar footer shows a "Connected to Supabase" status card.

## Routes and guards

| Route | Page | Allowed roles |
| --- | --- | --- |
| `/login` | Login | Public |
| `/` | Dashboard (content varies by role) | All |
| `/applicants` | Applicant list | HR |
| `/applicants/:id` | Applicant detail | HR |
| `/applicants/:id/convert` | Convert to employee (3 steps) | HR |
| `/employees` | Employee list (Supervisor sees "My Team") | HR, Supervisor |
| `/employees/new` | Add direct hire | HR |
| `/employees/:id` | Employee profile | HR, Supervisor (own team), Employee (self only) |
| `/me` | Shortcut to own profile | Employee |
| `/leave` | Leave requests (own / team / all by role) | All |
| `/leave/new` | File leave | All |
| `/leave/calendar` | Leave calendar (month, week, team timeline) | All (supervisor: team; employee: own and coverage without reasons) |
| `/access` | User Access (accounts and roles) | HR |
| `/leave-balances` | Balances and adjustments | HR (Supervisor read-only view of team) |
| `/reports` | Report picker | HR, Supervisor |
| `/reports/:reportId` | A single report | HR, Supervisor |
| `/audit` | Audit trail | HR |
| `/setup/*` | Departments, positions, types, leave types, holidays | HR (Supervisor view-only) |
| `*` | Not found | All |

Guard behavior:

- Not logged in: redirect to `/login`, return to the original URL after sign-in.
- Logged in without permission: show a "You don't have access" page (not a blank screen, not a silent redirect).
- Role comes from the `users` table (`role_id` joined to `roles`), loaded once after login and cached.
- Row scoping (a supervisor seeing only their team, an employee only themselves) is enforced by RLS. The UI also filters queries so the lists make sense.

## Implementation notes

- One `ProtectedRoute` component takes `allowedRoles`. The menu is generated from a single config array (label, path, icon, roles) so menu and routes never drift apart.
- A `usePermissions()` hook exposes checks like `can('leave.approve')` so pages do not compare role strings.
