import React from "react";
import { CAPABILITY_CATEGORIES, LANGUAGE_CAPABILITIES, type CapabilityCategory, type CapabilityStatus } from "@shared/languageCapabilities";

const categoryLabels: Record<CapabilityCategory, string> = {
  compile: "Compile",
  run: "Run",
  stdin: "Interactive stdin",
  syntaxValidation: "Syntax validation",
  testGeneration: "Test generation",
  testExecution: "Test execution",
  coverage: "Coverage analysis",
  mutation: "Mutation testing",
  differential: "Differential testing",
  security: "Security analysis",
  imports: "Controlled imports",
};

function statusClass(status: CapabilityStatus) {
  return status === "SUPPORTED" ? "capability-status capability-supported" : status === "PARTIALLY_SUPPORTED" ? "capability-status capability-partial" : "capability-status capability-unavailable";
}

export function CapabilityMatrix() {
  return <section className="capability-matrix" aria-labelledby="capability-matrix-title">
    <div className="capability-matrix-head">
      <div>
        <span className="section-label">LANGUAGE CAPABILITIES</span>
        <h3 id="capability-matrix-title">Analysis support matrix</h3>
        <p>Capabilities are reported honestly by language. Unsupported analysis is shown as NOT_SUPPORTED, not as a failure.</p>
      </div>
    </div>
    <div className="capability-table-wrap">
      <table className="capability-table">
        <thead><tr><th scope="col">Language</th>{CAPABILITY_CATEGORIES.map(category => <th scope="col" key={category}>{categoryLabels[category]}</th>)}</tr></thead>
        <tbody>{Object.entries(LANGUAGE_CAPABILITIES).map(([language, row]) => <tr key={language}>
          <th scope="row"><strong>{row.label}</strong><span>{row.extension}</span></th>
          {CAPABILITY_CATEGORIES.map(category => {
            const capability = row.capabilities[category];
            return <td key={category}><span className={statusClass(capability.status)} title={capability.detail}>{capability.status}</span><small>{capability.detail}</small></td>;
          })}
        </tr>)}</tbody>
      </table>
    </div>
    <div className="capability-legend" aria-label="Capability status legend">
      <span><i className="capability-dot capability-supported" />SUPPORTED</span>
      <span><i className="capability-dot capability-partial" />PARTIALLY_SUPPORTED</span>
      <span><i className="capability-dot capability-unavailable" />NOT_SUPPORTED</span>
    </div>
  </section>;
}
