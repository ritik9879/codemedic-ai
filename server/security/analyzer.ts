export type SecuritySeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type SecurityFinding = { rule: string; severity: SecuritySeverity; file: string; line: number; message: string; remediation: string };

const rules: Array<{ rule: string; severity: SecuritySeverity; pattern: RegExp; message: string; remediation: string }> = [
  { rule: "PY-EVAL", severity: "CRITICAL", pattern: /\beval\s*\(/, message: "Dynamic evaluation can execute attacker-controlled code.", remediation: "Replace eval with explicit parsing or a constrained data format." },
  { rule: "PY-EXEC", severity: "CRITICAL", pattern: /\bexec\s*\(/, message: "Dynamic execution can execute arbitrary source code.", remediation: "Remove exec and use an allow-listed operation map." },
  { rule: "SHELL-COMMAND", severity: "CRITICAL", pattern: /\bos\.system\s*\(|shell\s*=\s*True|subprocess\.Popen\s*\(/, message: "Shell execution can enable command injection or sandbox escape.", remediation: "Avoid shell execution and use fixed argument arrays when process execution is unavoidable." },
  { rule: "NETWORK-ACCESS", severity: "HIGH", pattern: /\b(requests|socket|urllib)\b/, message: "Network access can exfiltrate data or bypass isolation assumptions.", remediation: "Remove network access or route it through an explicit policy-controlled service." },
  { rule: "FILESYSTEM-MUTATION", severity: "HIGH", pattern: /\b(open|remove|unlink)\s*\(/, message: "Filesystem access may read or mutate files outside the intended workspace.", remediation: "Constrain paths to a temporary workspace and use least-privilege permissions." },
  { rule: "INFINITE-LOOP", severity: "HIGH", pattern: /\bwhile\s+True\s*:/, message: "An unconditional loop can exhaust CPU or prevent completion.", remediation: "Add a bounded termination condition or an iteration budget." },
  { rule: "RECURSION-RISK", severity: "MEDIUM", pattern: /\bdef\s+(\w+)\s*\([^)]*\)[\s\S]{0,300}\b\1\s*\(/, message: "Self-recursion may exhaust the call stack without a provable base case.", remediation: "Verify the base case and add a recursion or input-depth limit." },
];

export function analyzeSecurity(files: Array<{ path: string; content: string }>): SecurityFinding[] {
  const findings: SecurityFinding[] = [];
  for (const file of files) {
    const lines = file.content.split(/\r?\n/);
    lines.forEach((line, index) => {
      for (const rule of rules) {
        if (rule.pattern.test(line)) findings.push({ rule: rule.rule, severity: rule.severity, file: file.path, line: index + 1, message: rule.message, remediation: rule.remediation });
      }
    });
  }
  return findings;
}
