// Runs the real Dart scadnano code, so that the TypeScript port can be compared with it.
// README.md in this folder explains how to compile it to JavaScript, for compare.ts.
//
// Defines `scadnanoReference(json, actionsJson)`. It loads the design, applies the actions, and returns JSON:
//   {"ok": [the .sc file after loading, then after each action]}, with "crash": "..." if an action failed,
//   or {"error": "..."} if the design cannot be loaded
import 'dart:convert';
import 'dart:js' as js;

import 'package:scadnano_reducers/src/reducers/app_state_reducer.dart';
import 'package:scadnano_state_actions/src/actions/actions.dart' as actions;
import 'package:scadnano_state_actions/src/json_serializable.dart';
import 'package:scadnano_state_actions/src/state/address.dart';
import 'package:scadnano_state_actions/src/state/app_state.dart';
import 'package:scadnano_state_actions/src/state/app_ui_state.dart';
import 'package:scadnano_state_actions/src/state/design.dart';
import 'package:scadnano_state_actions/src/state/dna_end.dart';
import 'package:scadnano_state_actions/src/state/domain.dart';
import 'package:scadnano_state_actions/src/state/grid_position.dart';
import 'package:scadnano_state_actions/src/state/position3d.dart';
import 'package:scadnano_state_actions/src/util_state.dart' as util;

DNAEnd find_end(Design design, Map<String, dynamic> end) {
  var address = Address(helix_idx: end['helix'], offset: end['offset'], forward: end['forward']);
  bool is_5p = end['is5p'];
  return design.end_to_address.keys.firstWhere((e) => e.is_5p == is_5p && design.end_to_address[e] == address);
}

actions.Action parse_action(Design design, Map<String, dynamic> map) {
  switch (map['type']) {
    case 'nick':
      Domain domain = design
          .domains_on_helix(map['helix'])
          .firstWhere((d) => d.forward == map['forward'] && d.start < map['offset'] && map['offset'] < d.end);
      return actions.Nick(domain: domain, offset: map['offset']);
    case 'ligate':
      return actions.Ligate(dna_end: find_end(design, map['end']));
    case 'joinStrandsByCrossover':
      return actions.JoinStrandsByCrossover(
        dna_end_first_click: find_end(design, map['firstEnd']),
        dna_end_second_click: find_end(design, map['secondEnd']),
      );
    case 'addHelix':
      var gp = map['gridPosition'];
      if (gp != null) return actions.HelixAdd(grid_position: GridPosition(gp['h'], gp['v']));
      var p = map['position'];
      return actions.HelixAdd(position: Position3D(x: p['x'], y: p['y'], z: p['z']));
    case 'removeHelix':
      return actions.HelixRemove(map['helix']);
    case 'undo':
      return actions.Undo(map['times']);
    case 'redo':
      return actions.Redo(map['times']);
    default:
      throw ArgumentError('unknown action ${map['type']}');
  }
}

String run(String json, String actions_json) {
  List<String> results = [];
  try {
    util.color_cycler.idx = 0;
    var design = Design.from_json_str(json)!;
    results.add(json_encode(design));
    var state =
        (DEFAULT_AppState.toBuilder()
              ..maybe_design.replace(design)
              ..ui_state.replace(AppUIState.from_design(design))
              ..error_message = '')
            .build();
    for (var map in jsonDecode(actions_json)) {
      // Dart takes the group from the side view's displayed group, TypeScript from the action or the helix
      var group = map['group'] ?? (map['type'] == 'removeHelix' ? state.design.helices[map['helix']]!.group : null);
      if (group != null) {
        state = state.rebuild((b) => b..ui_state.storables.displayed_group_name = group);
      }
      state = app_state_reducer(state, parse_action(state.design, map));
      results.add(json_encode(state.design));
    }
    return jsonEncode({'ok': results});
  } catch (e) {
    var message = e is IllegalDesignError ? e.cause : '${e}';
    return jsonEncode(results.isEmpty ? {'error': message} : {'ok': results, 'crash': message});
  }
}

void main() {
  js.context['scadnanoReference'] = js.allowInterop(run);
}
