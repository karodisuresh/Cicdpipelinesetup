const express = require('express');
const executeQuery = require('../models/executeQuery');
const ExcelJS = require('exceljs');
const e = require('express');

exports.ranking = async (req, res) => {
    try {
        const { state_id, quarters, district_ids } = req.body;

        // Validate inputs
        if (!state_id || !quarters || !Array.isArray(quarters) || quarters.length === 0 ||
            !district_ids || !Array.isArray(district_ids) || district_ids.length === 0) {
            return res.status(400).json({
                status: false,
                message: "state_id, quarters (non-empty array), and district_ids (non-empty array) are required in the request body",
            });
        }

        // Create placeholders for district_ids and quarters
        const districtPlaceholders = district_ids.map(() => '?').join(',');
        const quarterPlaceholders = quarters.map(() => '?').join(',');

        // Fetch data
        const sql = `
            SELECT 
                s.state_id,
                s.total_population,
                d.district_name,
                d.total_population as district_wise_population,
                t.taluka_name,
                t.population as Talukas_wise_population,
                h.quarter AS quarter, 
                h.total_enrolled,
                h.total_enrolled_30,
                h.abha_number_count,
                h.total_screened_first_time AS screen_first_time,
                COALESCE(h.re_screened_bc, 0) + 
                COALESCE(h.re_screened_oc, 0) + 
                COALESCE(h.re_screened_dm, 0) + 
                COALESCE(h.re_screened_ht, 0) + 
                COALESCE(h.re_screened_cc, 0) AS ReScreened,
                COALESCE(h.diagnosed_ht, 0) AS diagnosed_ht,
                COALESCE(h.under_treatment_ht, 0) AS under_treatment_ht,
                COALESCE(h.control_ht, 0) AS under_control_ht,
                COALESCE(h.under_treatment_dm, 0) AS under_treatment_dm,
                COALESCE(h.control_dm, 0) AS  under_control_dm,
                COALESCE(h.total_referred_secondary, 0) AS total_referred_secondary,
                COALESCE(h.diagnosed_bc, 0) + 
                COALESCE(h.diagnosed_cc, 0) + 
                COALESCE(h.diagnosed_dm, 0) + 
                COALESCE(h.diagnosed_ht, 0) + 
                COALESCE(h.diagnosed_oc, 0) AS diagnosed_with_one_are_more,
                COALESCE(h.follow_up_adherence_dm, 0) + 
                COALESCE(h.follow_up_adherence_ht, 0) AS Follow_Up_Adherence,
                COALESCE(h.under_treatment_bc, 0) + 
                COALESCE(h.under_treatment_oc, 0) + 
                COALESCE(h.under_treatment_dm, 0) + 
                COALESCE(h.under_treatment_ht, 0) + 
                COALESCE(h.under_treatment_cc, 0) AS under_treatment
            FROM states AS s
            LEFT JOIN districts AS d ON d.state_id = s.state_id
            LEFT JOIN talukas AS t ON t.district_id = d.district_id
            LEFT JOIN phcs AS p ON p.taluka_id = t.taluka_id
            LEFT JOIN subcenters AS su ON su.phc_id = p.phc_id
            LEFT JOIN health_report AS h ON h.subcenter_id = su.subcenter_id
            WHERE s.state_id = ? 
            AND h.quarter IN (${quarterPlaceholders}) 
            AND d.district_id IN (${districtPlaceholders})
            AND t.taluka_name IS NOT NULL
        `;

        // Combine parameters for the query
        const params = [state_id, ...quarters, ...district_ids];

        const results = await executeQuery(sql, params);



        // Insert results into ranking_input_data table
        if (results.length > 0) {
            const insertSql = `
                INSERT INTO ranking_input_data (
                    state_id, 
                    total_population, 
                    district_name, 
                    district_wise_population, 
                    taluka_name, 
                    Talukas_wise_population, 
                    quarter, 
                    total_enrolled,
                    total_enrolled_30, 
                    abha_number_count, 
                    screen_first_time,
                    ReScreened,
                    diagnosed_ht,
                    under_treatment_ht,
                    under_control_ht,
                    under_treatment_dm,
                    under_control_dm,
                    total_referred_secondary,
                    diagnosed_with_one_are_more,
                    Follow_Up_Adherence,
                    under_treatment
                ) VALUES ?
            `;
            const insertValues = results.map(row => [
                row.state_id,
                row.total_population,
                row.district_name,
                row.district_wise_population,
                row.taluka_name,
                row.Talukas_wise_population,
                row.quarter,
                row.total_enrolled || 0,
                row.total_enrolled_30 || 0,
                row.abha_number_count || 0,
                row.screen_first_time || 0,
                row.ReScreened || 0,
                row.diagnosed_ht || 0,
                row.under_treatment_ht || 0,
                row.under_control_ht || 0,
                row.under_treatment_dm || 0,
                row.under_control_dm || 0,
                row.total_referred_secondary || 0,
                row.diagnosed_with_one_are_more || 0,
                row.Follow_Up_Adherence || 0,
                row.under_treatment || 0
            ]);

            await executeQuery(insertSql, [insertValues]);

            // Calculate aggregates and insert into calculate_ranking_input
            const calcInsertSql = `
                INSERT INTO calculate_ranking_input (
                    state_id, 
                    district_name, 
                    taluka_name, 
                    total_population, 
                    Enrolled, 
                    Enrolled30, 
                    abha_number, 
                    screened_first_time, 
                    re_screend, 
                    under_control_ht,
                    under_treatment_ht,
                    under_control_dm,
                    under_treatment_dm,
                    total_referred_secondary,
                    diagnosed_with_one_are_more,
                    Follow_Up_Adherence,
                    under_treatment,
                    quater
                ) VALUES ?
            `;
            const calcInsertValues = [];

            // Taluka-level aggregation with duplicate check
            const talukaAggSql = `
                SELECT 
                    state_id,
                    district_name,
                    taluka_name,
                    MAX(Talukas_wise_population) AS total_population,
                    SUM(COALESCE(total_enrolled, 0)) AS total_enrolled,
                    SUM(COALESCE(total_enrolled_30, 0)) AS total_enrolled_30,
                    SUM(COALESCE(abha_number_count, 0)) AS abha_number_count,
                    SUM(COALESCE(screen_first_time, 0)) AS screen_first_time,
                    SUM(COALESCE(ReScreened, 0)) AS ReScreened,
                    SUM(COALESCE(under_control_ht, 0)) AS under_control_ht,
                    SUM(COALESCE(under_treatment_ht, 0)) AS under_treatment_ht,
                    SUM(COALESCE(under_control_dm, 0)) AS under_control_dm,
                    SUM(COALESCE(under_treatment_dm, 0)) AS under_treatment_dm,
                    SUM(COALESCE(total_referred_secondary, 0)) AS total_referred_secondary,
                    SUM(COALESCE(diagnosed_with_one_are_more, 0)) AS diagnosed_with_one_are_more,
                    SUM(COALESCE(Follow_Up_Adherence, 0)) AS Follow_Up_Adherence,
                    SUM(COALESCE(under_treatment, 0)) AS under_treatment,
                    quarter
                FROM ranking_input_data
                WHERE state_id = ? 
                    AND quarter IN (${quarterPlaceholders}) 
                    AND district_wise_population IN (SELECT total_population FROM districts WHERE district_id IN (${districtPlaceholders}))
                    AND taluka_name IS NOT NULL
                GROUP BY state_id, district_name, taluka_name, quarter
            `;
            const talukaAggParams = [state_id, ...quarters, ...district_ids];
            const talukaAgg = await executeQuery(talukaAggSql, talukaAggParams);

            // Check for existing taluka-quarter entries
            const existingEntriesSql = `
                SELECT district_name, taluka_name, quater 
                FROM calculate_ranking_input 
                WHERE state_id = ? AND quater IN (${quarterPlaceholders})
            `;
            const existingEntries = await executeQuery(existingEntriesSql, [state_id, ...quarters]);
            const existingKeys = new Set(existingEntries.map(row => `${row.district_name}|${row.taluka_name}|${row.quater}`));

            for (const row of talukaAgg) {
                const key = `${row.district_name}|${row.taluka_name}|${row.quarter}`;
                if (!existingKeys.has(key)) {
                    calcInsertValues.push([
                        row.state_id,
                        row.district_name,
                        row.taluka_name,
                        Number(row.total_population),
                        Number(row.total_enrolled),
                        Number(row.total_enrolled_30),
                        Number(row.abha_number_count),
                        Number(row.screen_first_time),
                        Number(row.ReScreened),
                        Number(row.under_control_ht),
                        Number(row.under_treatment_ht),
                        Number(row.under_control_dm),
                        Number(row.under_treatment_dm),
                        Number(row.total_referred_secondary),
                        Number(row.diagnosed_with_one_are_more),
                        Number(row.Follow_Up_Adherence),
                        Number(row.under_treatment),
                        row.quarter
                    ]);
                }
            }

            // Insert into calculate_ranking_input
            if (calcInsertValues.length > 0) {
                await executeQuery(calcInsertSql, [calcInsertValues]);

                // Update calculate_ranking_input with calculated columns
                const updateSql = `
                    UPDATE calculate_ranking_input
                    SET 
                        Target_30_population = ROUND(total_population * 0.37, 2),
                        Enrolled_of_total_population_percentage = IF(total_population = 0, 0, ROUND((Enrolled / total_population) * 100, 2)),
                        enrolled30_of_Target30_percentage = IF(Target_30_population = 0, 0, ROUND((Enrolled30 / Target_30_population) * 100, 2)),
                        Target_30_Population_Screened_percentage = IF(Target_30_population = 0, 0, ROUND((screened_first_time / Target_30_population) * 100, 2)),
                        ABHA_to_Enrolled_population_percentage = IF(Enrolled = 0, 0, ROUND((abha_number / Enrolled) * 100, 2)),
                        under_control_percentage = IF(under_treatment_ht = 0, 0, ROUND((under_control_ht / under_treatment_ht) * 100, 2)),
                        under_control_percentage_dm= IF(under_treatment_dm = 0, 0, ROUND((under_control_dm / under_treatment_dm) * 100, 2)),
                        diagnosed_amanog_screen_percentage= IF(total_referred_secondary = 0, 0, ROUND((diagnosed_with_one_are_more / screened_first_time) * 100, 2)),
                        Follow_Up_percentage = IF(under_treatment = 0, 0, ROUND((Follow_Up_Adherence / under_treatment) * 100, 2))
                    WHERE state_id = ? 
                    AND quater IN (${quarterPlaceholders})
                    AND taluka_name IS NOT NULL
                `;
                await executeQuery(updateSql, [state_id, ...quarters]);
            }
        }
        const existingRankingEntriesSql = `
            SELECT district_name, taluka_name, quater 
            FROM ranking_data 
            WHERE state_id = ? AND quater IN (${quarterPlaceholders})
        `;
        const existingRankingEntries = await executeQuery(existingRankingEntriesSql, [state_id, ...quarters]);
        const existingRankingKeys = new Set(existingRankingEntries.map(row => `${row.district_name}|${row.taluka_name}|${row.quater}`));

        const rankingInsertSql = `
    INSERT INTO ranking_data (
        state_id, 
        district_name, 
        taluka_name, 
        quater, 
        Enrolment_30_Score_out_10, 
        Screening_Score_out_of_20,
        ABHA_score_of_10,
        Under_Control_HTN_Score_out_of_10,
        Under_Control_DM_Score_out_of_10,
        Diagnosed_among_screened_Score_out_of_20,
        Follow_Ups_Score_out_of_20,
        Total_Score_out_of_100
    ) VALUES ?
`;
        const rankingInsertValues = [];

        // Fetch calculated percentages for scores
        const scoreAggSql = `
      SELECT 
        state_id,
        district_name,
        taluka_name,
        quater,
        ROUND(LEAST((enrolled30_of_Target30_percentage / 20 * 2), 10), 1) AS Enrolment_30_Score_out_10,
        ROUND(LEAST((Target_30_Population_Screened_percentage / 10 * 2), 20), 1) AS Screening_Score_out_of_20,
        IF(ABHA_to_Enrolled_population_percentage IS NULL, '-', ROUND(LEAST((ABHA_to_Enrolled_population_percentage / 10), 10), 1)) AS ABHA_score_of_10,
        IF(under_control_percentage IS NULL, '-', ROUND(LEAST((under_control_percentage / 10), 10), 1)) AS Under_Control_HTN_Score_out_of_10,
        IF(under_control_percentage_dm IS NULL, '-', ROUND(LEAST((under_control_percentage_dm / 10), 10), 1)) AS Under_Control_DM_Score_out_of_10,
        IF(diagnosed_amanog_screen_percentage IS NULL, '-', ROUND(LEAST((diagnosed_amanog_screen_percentage / 10 * 2), 20), 1)) AS Diagnosed_among_screened_Score_out_of_20,
        IF(Follow_Up_percentage IS NULL, '-', ROUND(LEAST((Follow_Up_percentage / 10 * 2), 20), 1)) AS Follow_Ups_Score_out_of_20,
        ROUND(
            COALESCE(ROUND(LEAST((enrolled30_of_Target30_percentage / 20 * 2), 10), 1), 0) +
            COALESCE(ROUND(LEAST((Target_30_Population_Screened_percentage / 10 * 2), 20), 1), 0) +
            COALESCE(IF(ABHA_to_Enrolled_population_percentage IS NULL, 0, ROUND(LEAST((ABHA_to_Enrolled_population_percentage / 10), 10), 1)), 0) +
            COALESCE(IF(under_control_percentage IS NULL, 0, ROUND(LEAST((under_control_percentage / 10), 10), 1)), 0) +
            COALESCE(IF(under_control_percentage_dm IS NULL, 0, ROUND(LEAST((under_control_percentage_dm / 10), 10), 1)), 0) +
            COALESCE(IF(diagnosed_amanog_screen_percentage IS NULL, 0, ROUND(LEAST((diagnosed_amanog_screen_percentage / 10 * 2), 20), 1)), 0) +
            COALESCE(IF(Follow_Up_percentage IS NULL, 0, ROUND(LEAST((Follow_Up_percentage / 10 * 2), 20), 1)), 0),
            1
        ) AS Total_Score_out_of_100
    FROM calculate_ranking_input
    WHERE state_id = ? 
    AND quater IN (${quarterPlaceholders})
    AND taluka_name IS NOT NULL
`;
        const scoreAggParams = [state_id, ...quarters];
        const scoreAgg = await executeQuery(scoreAggSql, scoreAggParams);

        for (const row of scoreAgg) {
            const key = `${row.district_name}|${row.taluka_name}|${row.quater}`;
            if (!existingRankingKeys.has(key)) {
                rankingInsertValues.push([
                    row.state_id,
                    row.district_name,
                    row.taluka_name,
                    row.quater,
                    row.Enrolment_30_Score_out_10,
                    row.Screening_Score_out_of_20,
                    row.ABHA_score_of_10,
                    row.Under_Control_HTN_Score_out_of_10,
                    row.Under_Control_DM_Score_out_of_10,
                    row.Diagnosed_among_screened_Score_out_of_20,
                    row.Follow_Ups_Score_out_of_20,
                    row.Total_Score_out_of_100
                ]);
            }
        }

        // Insert into ranking_data
        if (rankingInsertValues.length > 0) {
            await executeQuery(rankingInsertSql, [rankingInsertValues]);
        }


        // Default JSON response
        res.status(200).json({
            status: true,
            message: "Ranking Data Retrieved Successfully",
            data: results,
        });
    } catch (error) {
        console.error('Error fetching or inserting ranking data:', {
            message: error.message,
            sql: error.sql || 'N/A',
            sqlMessage: error.sqlMessage || 'N/A'
        });
        res.status(500).json({
            status: false,
            message: "Internal Server Error",
            error: error.message
        });
    }
};