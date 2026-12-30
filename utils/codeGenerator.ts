import type { PseudoCode, Suggestion, TransformationLogEntry } from '../types';

export const generatePseudoCode = (suggestion: Suggestion): PseudoCode => {
  const { column_name, original_value, suggested_value, suggestion_type, row_index } = suggestion;

  const rCol = `\`${column_name.replace(/`/g, '')}\``;
  const pyCol = `'${column_name.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
  const orig = typeof original_value === 'string' ? `"${original_value.replace(/"/g, '\\"')}"` : 'NA';
  const sugg = typeof suggested_value === 'string' ? `"${suggested_value.replace(/"/g, '\\"')}"` : '""';

  let rCode = `# ${suggestion.description}`;
  let pythonCode = `# ${suggestion.description}`;

  switch (suggestion_type) {
    case 'STANDARDIZE_TEXT':
    case 'FIX_FORMAT':
    case 'IMPUTE_MISSING':
      if (row_index !== undefined && row_index !== null) {
        rCode += `\ndf[${row_index + 1}, "${column_name}"] <- ${sugg}`;
        pythonCode += `\ndf.loc[${row_index}, ${pyCol}] = ${sugg}`;
      } else {
        rCode += `\ndf <- df %>% mutate(${rCol} = if_else(${rCol} == ${orig}, ${sugg}, ${rCol}))`;
        pythonCode += `\ndf.loc[df[${pyCol}] == ${orig}, ${pyCol}] = ${sugg}`;
      }
      break;

    case 'FLAG_OUTLIER':
      if (row_index !== undefined && row_index !== null) {
        rCode += `\n# Review outlier at df[${row_index + 1}, "${column_name}"]`;
        pythonCode += `\n# Review outlier at df.loc[${row_index}, ${pyCol}]`;
      } else {
        rCode += `\n# Review outliers in column '${column_name}'`;
        pythonCode += `\n# Review outliers in column '${column_name}'`;
      }
      break;

    case 'REMOVE_DUPLICATE':
      rCode += `\ndf <- df %>% distinct()`;
      pythonCode += `\ndf = df.drop_duplicates().reset_index(drop=True)`;
      break;

    default:
      rCode += `\n# Manual review recommended for '${column_name}'`;
      pythonCode += `\n# Manual review recommended for '${column_name}'`;
      break;
  }

  return { r: rCode, python: pythonCode };
};

export function buildFullScript(
  logEntries: TransformationLogEntry[],
  fileName: string,
  lang: 'r' | 'python'
): string {
  const safeName = fileName || 'dataset.csv';
  const baseName = safeName.replace(/\.csv$/i, '');
  const outName = `${baseName}_cleaned.csv`;
  // logEntries is stored newest-first; reverse for chronological script execution
  const steps = [...logEntries].reverse();

  if (lang === 'python') {
    const header = [
      '# Aura Data Cleaning Pipeline (Python / pandas)',
      `# Source dataset: ${safeName}`,
      `# Generated: ${new Date().toISOString()}`,
      '',
      'import pandas as pd',
      '',
      `df = pd.read_csv("${safeName}", dtype=str)`,
      '',
    ].join('\n');

    const body =
      steps.length === 0
        ? '# No transformations applied yet.\n'
        : steps
            .map(
              (entry, idx) =>
                `# Step ${idx + 1} (${entry.source === 'ai' ? 'AI suggestion' : 'Manual'})\n${entry.pseudoCode.python}`
            )
            .join('\n\n') + '\n';

    const footer = `\n# Save cleaned dataset\ndf.to_csv("${outName}", index=False)\nprint(f"Saved ${outName}: {len(df)} rows x {len(df.columns)} columns")\n`;
    return `${header}${body}${footer}`;
  }

  const header = [
    '# Aura Data Cleaning Pipeline (R / tidyverse)',
    `# Source dataset: ${safeName}`,
    `# Generated: ${new Date().toISOString()}`,
    '',
    'library(dplyr)',
    'library(readr)',
    'library(stringr)',
    'library(tidyr)',
    '',
    `df <- read_csv("${safeName}", col_types = cols(.default = "c"))`,
    '',
  ].join('\n');

  const body =
    steps.length === 0
      ? '# No transformations applied yet.\n'
      : steps
          .map(
            (entry, idx) =>
              `# Step ${idx + 1} (${entry.source === 'ai' ? 'AI suggestion' : 'Manual'})\n${entry.pseudoCode.r}`
          )
          .join('\n\n') + '\n';

  const footer = `\n# Save cleaned dataset\nwrite_csv(df, "${outName}")\nmessage(sprintf("Saved ${outName}: %d rows x %d columns", nrow(df), ncol(df)))\n`;
  return `${header}${body}${footer}`;
}
