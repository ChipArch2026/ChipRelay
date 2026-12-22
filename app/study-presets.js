'use strict';
const RelayPresets={
  "rc": {
    "format": "relay-study/1",
    "name": "RC 驱动与建立",
    "revision": "RC1",
    "variables": {
      "r_ohm": [
        1000,
        500,
        330,
        250,
        220
      ]
    },
    "conditions": {
      "c_nf": [
        100,
        200
      ]
    },
    "analyses": [
      {
        "net": "* ChipSkills RC\nV1 in 0 PULSE(0 1 0 1n 1n 2m 4m)\nR1 in out {{r_ohm}}\nC1 out 0 {{c_nf}}n",
        "analysis": ".tran 0.2u 500u",
        "measures": ".meas tran v100 FIND v(out) AT=100u\n.meas tran idrive_min MIN i(V1) FROM=0 TO=100u"
      }
    ],
    "metrics": [
      {
        "key": "V100",
        "formula": "v100",
        "unit": "V",
        "op": ">=",
        "limit": 0.6
      },
      {
        "key": "Peak",
        "formula": "-1000*idrive_min",
        "unit": "mA",
        "op": "<=",
        "limit": 4.5,
        "target": 4
      }
    ],
    "objective": "V100",
    "rounds": 5
  },
  "divider": {
    "format": "relay-study/1",
    "name": "分压器负载调整率",
    "revision": "DIV1",
    "variables": {
      "top_ohm": [
        2000,
        1000,
        750,
        500
      ]
    },
    "conditions": {
      "load_ohm": [
        10000,
        47000,
        100000
      ]
    },
    "analyses": [
      {
        "net": "VDD rail 0 1.8\nR1 rail out {{top_ohm}}\nR2 out 0 1000\nRL out 0 {{load_ohm}}",
        "analysis": ".dc VDD 1.6 2.0 0.01",
        "measures": ".meas dc mid_v FIND v(out) AT=1.8\n.meas dc current_a FIND i(VDD) AT=1.8"
      }
    ],
    "metrics": [
      {
        "key": "Error",
        "formula": "1000*abs(mid_v-0.9)",
        "unit": "mV",
        "op": "<=",
        "limit": 60
      },
      {
        "key": "Supply",
        "formula": "-1000*current_a",
        "unit": "mA",
        "op": "<=",
        "limit": 1.3
      }
    ],
    "objective": "Error",
    "rounds": 4
  },
  "amp": {
    "format": "relay-study/1",
    "name": "放大器交流与瞬态",
    "revision": "MOS1",
    "variables": {
      "w_um": [
        8,
        12
      ],
      "cc_pf": [
        2,
        3
      ],
      "ib_ua": [
        12,
        16
      ]
    },
    "conditions": {
      "vdd": [
        1.62,
        1.8,
        1.98
      ],
      "temp_c": [
        -40,
        27,
        85
      ],
      "cl_pf": [
        5,
        8,
        16
      ]
    },
    "analyses": [
      {
        "net": ".temp {{temp_c}}\n.options reltol=1e-6 vntol=1e-9 abstol=1e-14\n.model Tn NMOS (LEVEL=1 VTO=0.45 KP=200u LAMBDA=0.04)\n.model Tp PMOS (LEVEL=1 VTO=-0.45 KP=100u LAMBDA=0.04)\nVDD rail 0 {{vdd}}\nIref rail bias {{ib_ua}}u\nM8 bias bias 0 0 Tn W=10u L=1u\nM5 tail bias 0 0 Tn W=10u L=1u\nM1 vd vm tail 0 Tn W={{w_um}}u L=1u\nM2 vx vp tail 0 Tn W={{w_um}}u L=1u\nM3 vd vd rail rail Tp W=20u L=1u\nM4 vx vd rail rail Tp W=20u L=1u\nM6 out vx rail rail Tp W=320u L=1u\nM7 out bias 0 0 Tn W=80u L=1u\nCC vx out {{cc_pf}}p\nCL out 0 {{cl_pf}}p\nVIN vp 0 DC 0.9 AC 1\nEbuf sense 0 out 0 1\nRfb sense vm 1Meg\nCfb vm 0 10k",
        "analysis": ".ac dec 200 1 1G",
        "measures": ".meas ac vlow FIND v(out) AT=1\n.meas ac gain_db FIND vdb(out) AT=1\n.meas ac cross_hz WHEN vdb(out)=0 FALL=1\n.meas ac phase_rad FIND vp(out) WHEN vdb(out)=0 FALL=1"
      },
      {
        "net": ".temp {{temp_c}}\n.options reltol=1e-6 vntol=1e-9 abstol=1e-14\n.model Tn NMOS (LEVEL=1 VTO=0.45 KP=200u LAMBDA=0.04)\n.model Tp PMOS (LEVEL=1 VTO=-0.45 KP=100u LAMBDA=0.04)\nVDD rail 0 {{vdd}}\nIref rail bias {{ib_ua}}u\nM8 bias bias 0 0 Tn W=10u L=1u\nM5 tail bias 0 0 Tn W=10u L=1u\nM1 vd out tail 0 Tn W={{w_um}}u L=1u\nM2 vx vp tail 0 Tn W={{w_um}}u L=1u\nM3 vd vd rail rail Tp W=20u L=1u\nM4 vx vd rail rail Tp W=20u L=1u\nM6 out vx rail rail Tp W=320u L=1u\nM7 out bias 0 0 Tn W=80u L=1u\nCC vx out {{cc_pf}}p\nCL out 0 {{cl_pf}}p\nVIN vp 0 PWL(0 0.9 10n 0.9 11n 1 310n 1)",
        "analysis": ".tran 0.1n 310n 0 0.1n",
        "measures": ".meas tran peak_v MAX v(out) FROM=10n TO=300n\n.meas tran late_hi_v MAX v(out) FROM=200n TO=300n\n.meas tran late_lo_v MIN v(out) FROM=200n TO=300n\n.meas tran idle_v FIND v(out) AT=5n\n.meas tran idle_a FIND i(VDD) AT=5n"
      }
    ],
    "metrics": [
      {
        "key": "Gain",
        "formula": "gain_db",
        "unit": "dB",
        "op": ">=",
        "limit": 50
      },
      {
        "key": "Speed",
        "formula": "cross_hz/1e6",
        "unit": "MHz",
        "op": ">=",
        "limit": 5
      },
      {
        "key": "PM",
        "formula": "180+phase_rad*180/3.141592653589793",
        "unit": "deg",
        "op": ">=",
        "limit": 60
      },
      {
        "key": "Peak",
        "formula": "max(0,1000*(peak_v-1))",
        "unit": "%",
        "op": "<=",
        "limit": 6
      },
      {
        "key": "Error",
        "formula": "1000*max(abs(late_hi_v-1),abs(late_lo_v-1))",
        "unit": "%",
        "op": "<=",
        "limit": 0.1
      },
      {
        "key": "Power",
        "formula": "-idle_a*vdd*1e6",
        "unit": "uW",
        "op": "<=",
        "limit": 400,
        "target": 250
      },
      {
        "key": "Offset",
        "formula": "1000*abs(idle_v-0.9)",
        "unit": "mV",
        "op": "<=",
        "limit": 5
      }
    ],
    "objective": "Speed",
    "rounds": 3
  }
};
if(typeof module!=='undefined')module.exports=RelayPresets;
