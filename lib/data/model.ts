// GENERATED FILE. Do not edit by hand.
// Regenerate with: npm run data:panel && npm run train
//
// Trained by training/train.py (scikit-learn) on a panel of 20 metros from
// FHFA's all-transactions house price index, 2,832 metro-quarters. Validated
// with purged walk-forward folds: training rows whose target resolves inside the
// test window are dropped, so no fold can see its own answer.
//
// Scored for San Diego as of 2026Q3.
// Trained: 2026-12-31
//
// READ THE VALIDATION NUMBERS BEFORE TRUSTING THE FORECAST. In particular check
// `preCrash`, which reports what each model would have said going into 2008, and
// `upRate`, which is the accuracy of simply always predicting "prices rise".

export interface FeatureSpec {
  key: string;
  label: string;
}

export const MODEL_FEATURES: readonly FeatureSpec[] = [
  {
    "key": "mom3",
    "label": "3-month momentum"
  },
  {
    "key": "mom12",
    "label": "12-month momentum"
  },
  {
    "key": "mom24",
    "label": "24-month momentum"
  },
  {
    "key": "real_price_z",
    "label": "Real price vs own history"
  },
  {
    "key": "dev_from_trend",
    "label": "Deviation from 10-year trend"
  },
  {
    "key": "burden_z",
    "label": "Payment burden vs own history"
  },
  {
    "key": "rate",
    "label": "Mortgage rate level"
  },
  {
    "key": "rate_chg12",
    "label": "12-month change in rates"
  },
  {
    "key": "supply",
    "label": "Months' supply of new homes"
  },
  {
    "key": "delinquency",
    "label": "Mortgage delinquency"
  },
  {
    "key": "unemployment",
    "label": "Unemployment rate"
  },
  {
    "key": "unemp_chg12",
    "label": "12-month change in unemployment"
  }
];

export const MODEL_TRAINED = "2026-12-31";
export const MODEL_METROS = 20;
export const MODEL_OBSERVATIONS = 2832;
export const MODEL_SCORED_MONTH = "2026Q3";
export const DRAWDOWN_THRESHOLD = -0.1;

export const MODELS = {
  "12": {
    "horizon": 12,
    "observations": 2752,
    "test_predictions": 1792,
    "folds": 12,
    "up_rate": 0.7622767857142857,
    "drawdown_base_rate": 0.04575892857142857,
    "models": {
      "ridge": {
        "r2": -0.5048307861066734,
        "skill_vs_mean": -0.3549869783494357,
        "skill_vs_momentum": -1.0932609759978265,
        "rmse": 0.10526161429128716,
        "directional_accuracy": 0.8526785714285714,
        "r2_rising": 0.04428480378697719,
        "r2_falling": -3.1201487530834866
      },
      "gradient_boosting": {
        "r2": 0.4156957966118179,
        "skill_vs_mean": 0.4738779972503142,
        "skill_vs_momentum": 0.18721679649549894,
        "rmse": 0.06559121829636566,
        "directional_accuracy": 0.8270089285714286,
        "r2_rising": 0.12944988133509894,
        "r2_falling": 0.0932533801887323
      },
      "random_forest": {
        "r2": 0.1548004921557682,
        "skill_vs_mean": 0.23896139166632968,
        "skill_vs_momentum": -0.17569574136655386,
        "rmse": 0.07888706711847765,
        "directional_accuracy": 0.7572544642857143,
        "r2_rising": -0.3030578747431216,
        "r2_falling": -0.25083498886464706
      }
    },
    "classifiers": {
      "logistic": {
        "auc": 0.33146840678933104,
        "brier": 0.06131014054611316,
        "pre_crash_prob": 0.0,
        "pre_crash_actual": 0.0
      },
      "gradient_boosting": {
        "auc": 0.32519968620738837,
        "brier": 0.06068769532231061,
        "pre_crash_prob": 0.0,
        "pre_crash_actual": 0.0
      }
    },
    "pre_crash": {
      "ridge": {
        "predicted": 0.11038673348478614,
        "flagged_negative": 0.005
      },
      "gradient_boosting": {
        "predicted": 0.11447877200347895,
        "flagged_negative": 0.0
      },
      "random_forest": {
        "predicted": 0.10309143920182962,
        "flagged_negative": 0.0
      }
    },
    "final": {
      "coefficients": [
        0.018145911368839637,
        0.02534660878050906,
        0.002658498796321284,
        0.0008726478693876682,
        -0.01978251715793036,
        0.005440968891064834,
        -0.013997546659685148,
        0.006176123777620834,
        -0.026372613998983798,
        -0.01666242182877715,
        0.010503319916273858,
        0.006447991389998631
      ],
      "intercept": 0.044830554857528536,
      "classifier_coefficients": [
        -0.35115271520732316,
        -0.7884384436228069,
        -0.29390615431248696,
        0.27054464597110506,
        0.5547519262769489,
        -0.04754973718039847,
        -0.10101120850993375,
        -0.163384528410733,
        0.8313707733549492,
        -0.043024866526226745,
        -0.19398867587666516,
        -0.28600925956428086
      ],
      "classifier_intercept": -4.970001702555376,
      "scaler_mean": [
        0.011182990296066791,
        0.044393694653779764,
        0.08880322591633133,
        1.0372680732187824,
        0.08445228172782794,
        -0.358654617558268,
        5.886672093023256,
        -0.09898590116279067,
        5.901119476744186,
        3.7772819767441868,
        5.700915552325581,
        -0.04452543604651161
      ],
      "scaler_scale": [
        0.02244291922266926,
        0.07380205703804685,
        0.1347913346942717,
        1.2126630900445654,
        0.18676607492727385,
        1.188823543399535,
        1.7302491203229022,
        0.8683113916828586,
        1.8025470102726169,
        2.8407923521318796,
        1.7564184416052546,
        1.5292024192430203
      ],
      "current": {
        "ridge": -0.015208335010337408,
        "gradient_boosting": 0.006463239086212545,
        "crash_probability_logistic": 0.06239825721686305,
        "crash_probability_gbm": 5.5081578090076924e-05
      },
      "current_features": {
        "mom3": -0.002361112208014327,
        "mom12": 0.020865557298533573,
        "mom24": 0.03624662384059908,
        "real_price_z": 1.6322245009684369,
        "dev_from_trend": 0.11302813215478352,
        "burden_z": 2.0172769543362468,
        "rate": 6.6792,
        "rate_chg12": 0.11299999999999955,
        "supply": 8.9667,
        "delinquency": 1.81,
        "unemployment": 4.1333,
        "unemp_chg12": -0.20000000000000018
      }
    }
  },
  "24": {
    "horizon": 24,
    "observations": 2672,
    "test_predictions": 1712,
    "folds": 11,
    "up_rate": 0.7575934579439252,
    "drawdown_base_rate": 0.11273364485981309,
    "models": {
      "ridge": {
        "r2": -1.7826143560427998,
        "skill_vs_mean": -1.3829009712524591,
        "skill_vs_momentum": -2.43039499098098,
        "rmse": 0.2606207580393925,
        "directional_accuracy": 0.8119158878504673,
        "r2_rising": -0.3890993783458192,
        "r2_falling": -6.621121945530524
      },
      "gradient_boosting": {
        "r2": 0.1329373213120265,
        "skill_vs_mean": 0.25748801852636183,
        "skill_vs_momentum": -0.06891113509083979,
        "rmse": 0.14548148970098368,
        "directional_accuracy": 0.7610981308411215,
        "r2_rising": -0.23197674304818938,
        "r2_falling": -0.10249417426788576
      },
      "random_forest": {
        "r2": 0.021933242229731587,
        "skill_vs_mean": 0.16242930969602587,
        "skill_vs_momentum": -0.20575648559204462,
        "rmse": 0.15451361100821884,
        "directional_accuracy": 0.7435747663551402,
        "r2_rising": -0.4674207551912115,
        "r2_falling": -0.11990207332904745
      }
    },
    "classifiers": {
      "logistic": {
        "auc": 0.6007292771696678,
        "brier": 0.10404153605849042,
        "pre_crash_prob": 0.004033723969172695,
        "pre_crash_actual": 0.065
      },
      "gradient_boosting": {
        "auc": 0.6021516746427804,
        "brier": 0.14129915289487824,
        "pre_crash_prob": 0.00041597732618527616,
        "pre_crash_actual": 0.065
      }
    },
    "pre_crash": {
      "ridge": {
        "predicted": 0.19966155801962981,
        "flagged_negative": 0.0
      },
      "gradient_boosting": {
        "predicted": 0.1776103735088543,
        "flagged_negative": 0.005
      },
      "random_forest": {
        "predicted": 0.17751347966451378,
        "flagged_negative": 0.005
      }
    },
    "final": {
      "coefficients": [
        0.027954551251010477,
        0.04265827543580477,
        0.0013968966904346145,
        0.0002917786709085862,
        -0.04767298748230744,
        0.0017671107377894989,
        -0.030685627992787796,
        0.010605693991986916,
        -0.0529802567893706,
        -0.029301867011073197,
        0.006800270500065033,
        0.024721216654041908
      ],
      "intercept": 0.0907619007627298,
      "classifier_coefficients": [
        -0.5141308827261739,
        -0.7969945932696096,
        -0.07554456765650318,
        0.608595043919561,
        0.8268119028226943,
        -0.05286973658803009,
        0.03909006309017938,
        -0.321817868749366,
        0.900885347936281,
        -0.020351371623706,
        0.11964807631193564,
        -0.22428735072931563
      ],
      "classifier_intercept": -3.747894624128356,
      "scaler_mean": [
        0.011271686434963556,
        0.044491681708214076,
        0.08798271243822342,
        1.013229572295038,
        0.08174220883132717,
        -0.4179404421182854,
        5.861593862275449,
        -0.10626796407185628,
        5.816622155688623,
        3.8374251497005982,
        5.749297005988024,
        -0.05189550898203599
      ],
      "scaler_scale": [
        0.022691730908049684,
        0.07476856526118744,
        0.13610217290456272,
        1.2184138842382375,
        0.1881221547339101,
        1.1494522493106003,
        1.7494473805754913,
        0.869858048139936,
        1.7587314044793594,
        2.8613407547959255,
        1.7592709362536303,
        1.5510797759583537
      ],
      "current": {
        "ridge": -0.038485413015737796,
        "gradient_boosting": 0.01304714315048583,
        "crash_probability_logistic": 0.20634306172859504,
        "crash_probability_gbm": 0.018578399985179885
      },
      "current_features": {
        "mom3": -0.002361112208014327,
        "mom12": 0.020865557298533573,
        "mom24": 0.03624662384059908,
        "real_price_z": 1.6322245009684369,
        "dev_from_trend": 0.11302813215478352,
        "burden_z": 2.0172769543362468,
        "rate": 6.6792,
        "rate_chg12": 0.11299999999999955,
        "supply": 8.9667,
        "delinquency": 1.81,
        "unemployment": 4.1333,
        "unemp_chg12": -0.20000000000000018
      }
    }
  },
  "36": {
    "horizon": 36,
    "observations": 2592,
    "test_predictions": 1632,
    "folds": 11,
    "up_rate": 0.7573529411764706,
    "drawdown_base_rate": 0.16482843137254902,
    "models": {
      "ridge": {
        "r2": -0.9887936608327961,
        "skill_vs_mean": -0.6275271532926792,
        "skill_vs_momentum": -1.003847428662589,
        "rmse": 0.2985923815716198,
        "directional_accuracy": 0.633578431372549,
        "r2_rising": -0.8913853227971376,
        "r2_falling": -2.486606886661364
      },
      "gradient_boosting": {
        "r2": -0.08868546619197426,
        "skill_vs_mean": 0.10907541967899337,
        "skill_vs_momentum": -0.09692604869707999,
        "rmse": 0.2209200189583691,
        "directional_accuracy": 0.6917892156862745,
        "r2_rising": -0.34254969112523614,
        "r2_falling": -0.35245809498381964
      },
      "random_forest": {
        "r2": -0.23511543963522086,
        "skill_vs_mean": -0.010755391595322017,
        "skill_vs_momentum": -0.24446439394729147,
        "rmse": 0.23530851039081715,
        "directional_accuracy": 0.6537990196078431,
        "r2_rising": -0.4700011692878481,
        "r2_falling": -0.6305435264929025
      }
    },
    "classifiers": {
      "logistic": {
        "auc": 0.41670871437649837,
        "brier": 0.19188910411952967,
        "pre_crash_prob": 0.006022201895527672,
        "pre_crash_actual": 0.24
      },
      "gradient_boosting": {
        "auc": 0.45072372063592503,
        "brier": 0.18194986304825875,
        "pre_crash_prob": 0.00043517920902658364,
        "pre_crash_actual": 0.24
      }
    },
    "pre_crash": {
      "ridge": {
        "predicted": 0.26876006110802436,
        "flagged_negative": 0.0
      },
      "gradient_boosting": {
        "predicted": 0.20334476876654248,
        "flagged_negative": 0.0
      },
      "random_forest": {
        "predicted": 0.21514109050083924,
        "flagged_negative": 0.0
      }
    },
    "final": {
      "coefficients": [
        0.03472768522939812,
        0.052589105125111654,
        -0.015198702999876931,
        -0.008246353919669599,
        -0.061593800111230765,
        -0.004069704729328991,
        -0.03664903464302831,
        0.008998183287319893,
        -0.07491466488970583,
        -0.018623264992753862,
        -0.01819833505643316,
        0.033085640106756936
      ],
      "intercept": 0.1376911776187693,
      "classifier_coefficients": [
        -0.4059064935962082,
        -0.5210334852323959,
        -0.14288404217298817,
        0.8541476028288603,
        0.7832292203286212,
        0.1315152907927422,
        0.16536614023678442,
        -0.3809280653530074,
        1.009037614965217,
        -0.07264677759789498,
        0.12043435670490815,
        -0.18275017769785298
      ],
      "classifier_intercept": -3.2203921259975052,
      "scaler_mean": [
        0.011146847722757638,
        0.04354736790138544,
        0.086567083514347,
        0.9860589028221938,
        0.07786552581016754,
        -0.4802229061208973,
        5.839419290123456,
        -0.13025663580246913,
        5.741929475308642,
        3.9016666666666664,
        5.806888271604938,
        -0.05226327160493824
      ],
      "scaler_scale": [
        0.022768895691387382,
        0.07502794967431621,
        0.13658733803626427,
        1.2209216041902697,
        0.18878969139070725,
        1.0996930192841057,
        1.7658638896508847,
        0.8528150943079179,
        1.729167243117718,
        2.881289577538091,
        1.7546346675476283,
        1.566955542962263
      ],
      "current": {
        "ridge": -0.04510421716141258,
        "gradient_boosting": -0.09821964743603968,
        "crash_probability_logistic": 0.4835185733500652,
        "crash_probability_gbm": 0.37984203848731374
      },
      "current_features": {
        "mom3": -0.002361112208014327,
        "mom12": 0.020865557298533573,
        "mom24": 0.03624662384059908,
        "real_price_z": 1.6322245009684369,
        "dev_from_trend": 0.11302813215478352,
        "burden_z": 2.0172769543362468,
        "rate": 6.6792,
        "rate_chg12": 0.11299999999999955,
        "supply": 8.9667,
        "delinquency": 1.81,
        "unemployment": 4.1333,
        "unemp_chg12": -0.20000000000000018
      }
    }
  }
} as const;

export const MODEL_HORIZONS = [12, 24, 36];
