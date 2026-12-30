# Engineering Rules

## 1. Technology Stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS.
- **Backend:** Node.js, Express.js, TypeScript.
- **Database:** MongoDB with Mongoose.
- **Authentication:** Firebase Authentication.
- **Package manager:** npm.

## 2. Repository Structure

Use one Git repository with independently runnable frontend and backend applications.

```text
project/
├── frontend/
│   ├── src/
│   └── package.json
├── backend/
│   ├── src/
│   └── package.json
├── docs/
├── .gitignore
└── README.md
```

- Frontend and backend must have separate dependencies and scripts.
- Both applications must run independently.
- Do not introduce Turborepo, Nx, or workspace tooling.
- Keep frontend and backend responsibilities strictly separated.

## 3. Engineering Principles

- **Plan first, implement last.** Understand requirements and define the approach before writing code.
Do not assume anything. If there are any questions regarding the implementation or planning, please ask. 
- Investigate the existing codebase before making changes.
- Identify the root cause before fixing a problem.
- Never apply quick fixes, workarounds, or superficial patches to hide underlying issues.
- Prefer addressing the actual cause over treating symptoms.
- Avoid unnecessary complexity, duplication, and overengineering.
- Do not introduce abstractions without a clear reason.
- Consider maintainability, scalability, security, and performance.

## 4. Architecture Rules

- Maintain clear separation of concerns.
- Keep business logic separate from UI components and API routes.
- Use reusable, modular components and services.
- Keep API contracts explicit and consistent.
- Avoid tightly coupling frontend and backend.
- Validate data at application boundaries.

## 5. Code Quality

- Use TypeScript throughout frontend and backend.
- Avoid `any` unless absolutely necessary.
- Use clear, descriptive naming.
- Keep functions and components focused.
- Handle errors explicitly.
- Do not silently swallow errors.
- Remove unused code and dependencies.

## 6. Backend Rules

- Follow REST API conventions.
- Keep controllers thin and business logic in services.
- Use Mongoose models for database operations.
- Validate request inputs.
- Never expose secrets or sensitive information.
- Verify Firebase authentication tokens on protected endpoints.

## 7. Frontend Rules

- Build reusable and maintainable components.
- all screens should be responsvie and mobile friendly
- Keep API communication in a dedicated layer.
- Handle loading, error, empty, and success states.
- Keep UI components separate from business logic.
- Ensure responsive layouts and accessible interactions.

## 8. Testing and Verification

- Write tests for important business logic.
- Test both frontend and backend independently.
- Verify changes before considering work complete.
- Never claim something works without testing it.
- Do not weaken or remove tests just to make a build pass.

## 9. Change Management

Before implementing any change:

1. Understand the requirement.
2. Inspect the relevant code and dependencies.
3. Identify root causes and potential impact.
4. Define the implementation plan.
5. Implement the complete solution.
6. Run relevant tests and verify the result.
7. Document important architectural decisions.

Do not start coding before understanding the problem. Do not settle for a temporary fix when a proper solution is required.