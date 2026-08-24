# CodeMedic AI — CI Namespace Capability Investigation

**Checkpoint:** `1fca83e1`  
**Date:** 2026-08-24  
**Scope:** Infrastructure investigation only. No production code, PTY implementation, compiler, terminal, validation, Phase 1/2, Phase 3 product behavior, browser E2E, Phase 4, debugger, or notebook work was changed or started.

## Executive conclusion

The existing concurrent PTY path requires an unprivileged process to create and enter a **user namespace**, map the invoking UID to namespace-root, create new **mount**, **PID**, and **network** namespaces, fork the child into the PID namespace, and mount a private `/proc`. The exact production command is:

```text
unshare --user --map-root-user --mount --pid --fork --mount-proc --net \
  prlimit --cpu=30000 --as=536870912 --fsize=10485760 --nproc=128 -- <command>
```

The real GitHub-hosted runner was successfully used, but it failed the mandatory namespace prerequisite. Its exact probe reported `namespace_capability=FAIL`, and the real concurrent test failed with:

```text
unshare: write failed /proc/self/uid_map: Operation not permitted
```

This is a **runner security-policy/user-namespace capability failure**, not evidence of a PTY output-isolation failure. More CPU or RAM alone cannot be treated as sufficient. A runner is acceptable only after the exact `unshare` operation succeeds and the unchanged concurrent PTY 10/10 test passes.

> **REQUIRED RUNNER: NOT AVAILABLE**
>
> **CONCURRENT PTY: FAIL on the observed runner**
>
> **FULL REGRESSION: NOT VERIFIED**
>
> **BROWSER E2E: BLOCKED**

## 1. Exact operation required by the existing test path

The production sandbox definition is in `server/execution/compiler.ts`. It invokes `unshare` with these namespace and mapping flags:

| Flag | Required behavior |
|---|---|
| `--user` | Create a new user namespace. |
| `--map-root-user` | Map the invoking host UID to UID 0 inside the new user namespace. This requires a successful write to the child namespace's `uid_map`; the observed CI failure occurred at this boundary. |
| `--mount` | Create a separate mount namespace. |
| `--pid` | Create a separate PID namespace for subsequently forked children. |
| `--fork` | Fork the requested command as a child, which is necessary for the new PID namespace to contain the executed process. |
| `--mount-proc` | Mount `/proc` for the new PID namespace; this also implies a new mount namespace. |
| `--net` | Create an isolated network namespace. |

The util-linux documentation states that `--user` creates a user namespace, `--map-root-user` maps the current user to root, `--pid` creates a PID namespace, `--fork` forks the command as a child, and `--mount-proc` mounts proc for the new PID namespace [1]. Linux user namespaces begin without UID/GID mappings and expose `uid_map`/`gid_map` for defining them; the mapping operation is therefore a required capability boundary rather than a cosmetic probe [2]. PID namespace creation also depends on the kernel's PID namespace support and child-fork semantics [3].

The earlier local probe of the exact command returned exit code `0`, but that was the ordinary managed sandbox and is not evidence that the GitHub-hosted runner or any larger/self-hosted option has the same policy. No application test was run as part of that local probe.

## 2. Actual standard GitHub-hosted runner evidence

The workflow run was [GitHub Actions run `32771760671`](https://github.com/ritik9879/codemedic-ai/actions/runs/32771760671). It used a fresh GitHub-hosted Azure VM and completed disposable MariaDB schema/seed setup before the namespace-gated PTY test.

| Field | Actual result |
|---|---|
| Runner identity | `runnervm76f27` |
| Runner type | GitHub-hosted Linux Azure VM; `container_or_vm=microsoft` |
| Kernel | `Linux 6.17.0-1022-azure #22-Ubuntu SMP Mon Jul 27 17:24:03 UTC 2026 x86_64` |
| CPU | 2 logical CPUs |
| RAM | 7,938 MiB |
| Swap | 3,071 MiB |
| Shell process limit | 31,633 |
| Namespace capability probe | `FAIL` |
| Exact failing operation | `unshare` could not write `/proc/self/uid_map` |
| Concurrent PTY 10/10 | `FAIL` |
| OS-level cleanup step | `PASS` for the failed run; this does not convert the PTY gate to PASS |
| Disposable MariaDB | `PASS` |

The runner's failure is specific and reproducible in the run log: `unshare: write failed /proc/self/uid_map: Operation not permitted`. Because the user namespace mapping failed, the concurrent PTY test did not establish the required 10/10 execution result. The workflow correctly stopped the later full regression and release gates rather than hiding or weakening the failure.

## 3. Runner-option evaluation

| Runner option | CPU/RAM | Namespace | `unshare` | Result |
|---|---|---|---|---|
| **A. Standard GitHub-hosted runner** | **Actual:** 2 CPU / 7,938 MiB RAM / 31,633 shell process limit | **Actual:** FAIL | **Actual:** UID-map write denied | **Not usable; concurrent PTY FAIL** |
| **B. GitHub-hosted larger runner** | GitHub documents larger runners as managed VMs with more CPU/RAM/disk, but no larger runner was assigned or directly testable for this repository/session | **Not measured** | **Not run** | **Not proven usable** |
| **C. Disposable self-hosted Linux VM** | No self-hosted runner was registered for the repository; CPU/RAM/PID data unavailable | **Not measured** | **Not run** | **Not available** |
| **D. Disposable container/VM with required namespace capability** | No separate disposable container/VM with an independently verified user-namespace policy was attached or available | **Not measured** | **Not run** | **Not available** |

GitHub documents that larger runners are separately managed virtual machines with additional resources, but the documentation does not establish that a larger runner permits this exact unprivileged UID-map operation [4]. GitHub also documents that runner selection is controlled by labels/groups [5]. The repository has no registered self-hosted runners according to the repository runner API response (`total_count: 0`), so no self-hosted or disposable namespace-capable runner could be evaluated. The repository-level variable listing was not readable with the current token (`HTTP 403`), so no unverified larger-runner label is inferred from that API failure.

## 4. Required kernel/security capability

The required environment must allow an unprivileged test user to perform all of the following in one isolated process tree:

1. Create `CLONE_NEWUSER` and successfully establish the UID mapping represented by `--map-root-user`.
2. Establish the corresponding group mapping or otherwise satisfy the runtime's GID/setgroups policy.
3. Create `CLONE_NEWNS`, `CLONE_NEWPID`, and `CLONE_NEWNET` from the user namespace with the capabilities granted inside that namespace.
4. Fork the command into the new PID namespace and mount a private procfs instance.
5. Preserve sufficient PID/process capacity for ten simultaneous sessions, compiler/runtime children, the MariaDB service, and the test workers.
6. Permit the unchanged OS cleanup assertions to observe no test-created PTY helpers or zombies after completion.

A Linux user namespace normally gives the process a distinct UID/GID/capability view, and Linux permits the user namespace to be created before other namespace types so that the process can obtain the required capabilities for those namespaces [2]. The observed GitHub failure at `uid_map` means this prerequisite is denied by the runner's security configuration even though its resource capacity is higher than the original sandbox.

For safe CI use, this capability must be provided only inside a disposable, isolated runner whose lifecycle and filesystem are reset after the job. Enabling user namespaces in CodeMedic production infrastructure is outside this investigation and was not attempted. The correct infrastructure action is to supply a dedicated ephemeral Linux VM or equivalent runner with an explicitly verified user-namespace policy, not to change production limits or weaken the test.

## 5. Gate status and next action

The namespace prerequisite is not satisfied. Therefore no full regression was run after this investigation, and no browser verification or latency measurement was attempted. The correct next action is to attach or provision an ephemeral Linux runner and first run the exact capability probe and unchanged concurrent PTY 10/10 test. Only if both pass should the ordered cleanup, full no-exclusion regression, TypeScript, build, and later browser gates resume.

## References

[1]: https://man7.org/linux/man-pages/man1/unshare.1.html "unshare(1) — Linux manual page"

[2]: https://man7.org/linux/man-pages/man7/user_namespaces.7.html "user_namespaces(7) — Linux manual page"

[3]: https://man7.org/linux/man-pages/man7/pid_namespaces.7.html "pid_namespaces(7) — Linux manual page"

[4]: https://docs.github.com/actions/using-github-hosted-runners/about-larger-runners/about-larger-runners "GitHub Docs — Larger runners"

[5]: https://docs.github.com/actions/using-jobs/choosing-the-runner-for-a-job "GitHub Docs — Choosing the runner for a job"


## 6. Fresh attachment check for the requested ephemeral runner

A fresh probe was executed from the actual current test shell before any project tests. It reported hostname `87cd0e940adf`, Linux kernel `6.1.102`, 6 CPUs, 3,941 MiB RAM, 2,047 MiB swap, shell process limit 15,740, and no readable cgroup PID limit. The simple `unshare --user --map-root-user true` probe returned `PASS` with exit code 0, but this is the ordinary managed sandbox and not the requested ephemeral runner. The repository self-hosted runner registry returned `total_count: 0`.

The prior real GitHub-hosted run remains the only external runner evidence: it used `runnervm76f27` and failed the required UID-map operation with `Operation not permitted`. No ephemeral Linux VM/self-hosted runner with verified namespace capability is accessible to this execution session. Per the requested stop rule, no concurrent PTY test, OS cleanup test, full regression, release gates, or browser E2E was run after this attachment check.

**EPHEMERAL RUNNER: NOT AVAILABLE**
