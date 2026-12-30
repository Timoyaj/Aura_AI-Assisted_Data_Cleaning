import type { CsvData } from '../types';

export const SAMPLE_DATASET_NAME = 'customer_survey_2025.csv';

export const SAMPLE_DATASET: CsvData = {
  header: [
    'respondent_id',
    'full_name',
    'country',
    'age',
    'annual_income',
    'signup_date',
    'satisfaction',
  ],
  rows: [
    ['R-1001', '  maya chen  ', 'USA', '29', '72000', '2025-01-12', 'Very Satisfied'],
    ['R-1002', 'David Alvarez', 'usa', '34', '85500', '01/18/2025', 'Satisfied'],
    ['R-1003', 'Priya  Nair', 'United States', '41', '$112,000', '2025-01-22', 'Very Satisfied'],
    ['R-1004', 'Liam O\'Connor', 'Canada', '27', '64000', '22-01-2025', 'Neutral'],
    ['R-1005', 'Sofia Rossi', 'Italy', '38', 'N/A', '2025/02/03', 'Satisfied'],
    ['R-1006', 'Noah Kim', 'canada', '31', '78200', '2025-02-07', 'satisfied'],
    ['R-1007', 'Hannah Becker', 'Germany', '45', '94000', 'Feb 11, 2025', 'Very Satisfied'],
    ['R-1008', 'Marcus Grant', 'USA', '24', '58900', '2025-02-14', 'Neutral'],
    ['R-1009', 'Aisha Patel', 'UK', '36', '81500', '2025-02-18', 'Satisfied'],
    ['R-1010', 'Ethan Brooks', 'U.S.A.', '52', '480000', '2025-02-20', 'Dissatisfied'],
    ['R-1011', 'Clara Moreau', 'France', '33', '76000', '02/25/2025', 'Satisfied'],
    ['R-1012', 'Lucas Silva', 'Brazil', '28', 'null', '2025-03-01', 'Neutral'],
    ['R-1013', 'Elena Novak', 'Germany', '40', '89500', '2025-03-04', 'very satisfied'],
    ['R-1014', 'Omar Hassan', 'UK', '29', '69000', '2025-03-06', ''],
    ['R-1015', 'Zoe  Park', 'South Korea', '35', '91000', '2025-03-09', 'Very Satisfied'],
    ['R-1002', 'David Alvarez', 'usa', '34', '85500', '01/18/2025', 'Satisfied'],
    ['R-1016', 'Ben Foster', 'Canada', '', '67500', '2025-03-14', 'Satisfied'],
    ['R-1017', 'Mei Lin', 'USA', '44', '104000', '2025-03-16', 'Very Satisfied'],
    ['R-1018', 'Jonas Lind', 'Sweden', '39', '87000', '18/03/2025', 'Satisfied'],
    ['R-1019', 'Chloe Martin', 'France', '30', '-', '2025-03-21', 'Neutral'],
    ['R-1020', 'Samir Rao', 'India', '26', '53000', '2025-03-23', 'Satisfied'],
    ['R-1021', 'Rachel Green', 'USA', '37', '82400', '2025-03-25', 'Very Satisfied'],
    ['R-1022', 'Tomás Vega', 'Spain', '48', '74800', 'Mar 28, 2025', 'Neutral'],
    ['R-1023', 'Grace Liu', '  usa ', '32', '96200', '2025-03-30', 'Very Satisfied'],
  ],
};
