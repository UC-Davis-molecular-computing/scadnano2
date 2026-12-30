// Runs the real Dart scadnano code, so that the TypeScript port can be compared with it.
// README.md in this folder explains how to compile it to JavaScript, for compare.ts.
//
// Defines `scadnanoReference(json, actionsJson)`. It loads the design, applies the actions, and returns JSON:
//   {"ok": [the .sc file after loading, then after each action]}, with "crash": "..." if an action failed,
//   or {"error": "..."} if the design cannot be loaded
import 'dart:convert';
import 'dart:js' as js;

import 'package:built_collection/built_collection.dart';
import 'package:scadnano_reducers/src/reducers/app_state_reducer.dart';
import 'package:scadnano_reducers/src/reducers/strands_move_reducer.dart' show in_bounds_and_allowable;
import 'package:scadnano_state_actions/src/actions/actions.dart' as actions;
import 'package:scadnano_state_actions/src/json_serializable.dart';
import 'package:scadnano_state_actions/src/state/address.dart';
import 'package:scadnano_state_actions/src/state/app_state.dart';
import 'package:scadnano_state_actions/src/state/app_ui_state.dart';
import 'package:scadnano_state_actions/src/state/design.dart';
import 'package:scadnano_state_actions/src/state/crossover.dart';
import 'package:scadnano_state_actions/src/state/dna_end.dart';
import 'package:scadnano_state_actions/src/state/domain.dart';
import 'package:scadnano_state_actions/src/state/extension.dart';
import 'package:scadnano_state_actions/src/state/grid_position.dart';
import 'package:scadnano_state_actions/src/state/loopout.dart';
import 'package:scadnano_state_actions/src/state/position3d.dart';
import 'package:scadnano_state_actions/src/state/select_mode.dart';
import 'package:scadnano_state_actions/src/state/selectable.dart';
import 'package:scadnano_state_actions/src/state/strand.dart';
import 'package:scadnano_state_actions/src/state/strands_move.dart';
import 'package:scadnano_state_actions/src/util_state.dart' as util;

DNAEnd find_end(Design design, Map<String, dynamic> end) {
  var address = Address(helix_idx: end['helix'], offset: end['offset'], forward: end['forward']);
  bool is_5p = end['is5p'];
  return design.end_to_address.keys.firstWhere((e) => e.is_5p == is_5p && design.end_to_address[e] == address);
}

Strand strand_at(Design design, Map<String, dynamic> map) {
  Domain domain = design
      .domains_on_helix(map['helix'])
      .firstWhere((d) => d.forward == map['forward'] && d.start <= map['offset'] && map['offset'] < d.end);
  return design.substrand_to_strand[domain]!;
}

Address parse_address(Map<String, dynamic> map) =>
    Address(helix_idx: map['helix'], offset: map['offset'], forward: map['forward']);

AppState delete_strands(AppState state, Map<String, dynamic> map) {
  var strands = [for (var address in map['strands']) strand_at(state.design, address)];
  state = app_state_reducer(state, actions.SelectModesSet([SelectModeChoice.strand]));
  state = app_state_reducer(state, actions.SelectAll(selectables: strands.toBuiltList(), only: true));
  return app_state_reducer(state, actions.DeleteAllSelected());
}

// `kind` is as in parts.ts, except that the Dart version has no domain ends on circular strands: there, the first 5' and
// last 3' end count as ends of the strand.
Selectable find_part(Design design, Map<String, dynamic> part) {
  var address = parse_address(part);
  var strand = strand_at(design, part);
  Domain domain = strand.domains.firstWhere(
    (d) =>
        d.helix == address.helix_idx &&
        d.forward == address.forward &&
        d.start <= address.offset &&
        address.offset < d.end,
  );
  int idx = strand.substrands.indexOf(domain);
  switch (part['kind']) {
    case 'domain':
      return domain;
    case 'strandEnd5p':
      return strand.has_5p_extension ? strand.extensions.first.dnaend_free : domain.dnaend_5p;
    case 'strandEnd3p':
      return strand.has_3p_extension ? strand.extensions.last.dnaend_free : domain.dnaend_3p;
    case 'domainEnd5p':
      return domain.dnaend_5p;
    case 'domainEnd3p':
      return domain.dnaend_3p;
    case 'crossover':
      return strand.crossovers.firstWhere((crossover) => crossover.prev_domain_idx == idx);
    case 'loopout':
      return strand.loopouts.firstWhere((loopout) => loopout.prev_domain_idx == idx);
    case 'extension5p':
      return strand.extensions.first;
    case 'extension3p':
      return strand.extensions.last;
    case 'deletion':
      return strand.selectable_deletions.firstWhere((deletion) => deletion.address == address);
    case 'insertion':
      return strand.selectable_insertions.firstWhere((insertion) => insertion.address == address);
    case 'modification5p':
      return strand.selectable_modification_5p!;
    case 'modification3p':
      return strand.selectable_modification_3p!;
    case 'modificationInt':
      return strand.selectable_modifications_int_by_dna_idx[part['baseIdx']]!;
    default:
      throw ArgumentError('unknown part ${part['kind']}');
  }
}

const select_modes = {
  'domain': SelectModeChoice.domain,
  'strandEnd5p': SelectModeChoice.end_5p_strand,
  'strandEnd3p': SelectModeChoice.end_3p_strand,
  'domainEnd5p': SelectModeChoice.end_5p_domain,
  'domainEnd3p': SelectModeChoice.end_3p_domain,
  'crossover': SelectModeChoice.crossover,
  'loopout': SelectModeChoice.loopout,
  'extension': SelectModeChoice.extension_,
  'insertion': SelectModeChoice.insertion,
  'deletion': SelectModeChoice.deletion,
  'modification': SelectModeChoice.modification,
};

AppState delete_parts(AppState state, Map<String, dynamic> map) {
  var parts = [for (var part in map['parts']) find_part(state.design, part)];
  state = app_state_reducer(state, actions.SelectModesSet([for (var mode in map['modes']) select_modes[mode]!]));
  state = app_state_reducer(state, actions.SelectAll(selectables: parts.toBuiltList(), only: true));
  return app_state_reducer(state, actions.DeleteAllSelected());
}

// What insertion_deletion_batching.dart does, which cannot run outside of a browser.
AppState change_insertion_deletion(AppState state, Map<String, dynamic> map) {
  var design = state.design;
  var address = parse_address(map);
  Domain domain = domain_at(design, map);
  Insertion insertion_of(Domain domain) =>
      domain.insertions.firstWhere((insertion) => insertion.offset == address.offset);
  actions.InsertionOrDeletionAction action;
  bool all_helices = map['allHelices'] ?? false;
  switch (map['type']) {
    case 'addInsertion':
      action = actions.InsertionAdd(domain: domain, offset: address.offset, all_helices: all_helices);
      break;
    case 'addDeletion':
      action = actions.DeletionAdd(domain: domain, offset: address.offset, all_helices: all_helices);
      break;
    case 'removeInsertion':
      action = actions.InsertionRemove(domain: domain, insertion: insertion_of(domain));
      break;
    default:
      action = actions.DeletionRemove(domain: domain, offset: address.offset);
  }
  var helices = all_helices ? design.helix_idxs_in_group[design.group_name_of_domain(domain)]! : [address.helix_idx];
  var others = [
    for (int helix in helices)
      for (var other in design.domains_on_helix_at_offset_internal(helix, address.offset))
        if (other != domain) other,
  ];
  // cannot clone the action for a domain without an insertion there
  if (map['type'] == 'removeInsertion') others.removeWhere((d) => !d.insertions.any((i) => i.offset == address.offset));
  if (others.isEmpty) return app_state_reducer(state, action);
  return app_state_reducer(
    state,
    actions.BatchAction([action, for (var other in others) action.clone_for_other_domain(other)], ''),
  );
}

Domain domain_at(Design design, Map<String, dynamic> map) => design
    .domains_on_helix(map['helix'])
    .firstWhere((d) => d.forward == map['forward'] && d.start <= map['offset'] && map['offset'] < d.end);

actions.Action parse_length_change(Design design, Map<String, dynamic> map) {
  int? length = map['length'];
  switch (map['type']) {
    case 'setInsertionLengths':
      var domains = [for (var address in map['insertions']) domain_at(design, address)];
      return actions.InsertionsLengthChange(
        insertions: [
          for (int i = 0; i < domains.length; i++)
            domains[i].insertions.firstWhere((insertion) => insertion.offset == map['insertions'][i]['offset']),
        ],
        domains: domains,
        length: length!,
      );
    case 'setLoopoutLengths':
      var found = [
        for (var address in map['loopouts'])
          () {
            var strand = strand_at(design, address);
            int idx = strand.substrands.indexOf(domain_at(design, address));
            for (var loopout in strand.loopouts) if (loopout.prev_domain_idx == idx) return loopout;
            return strand.crossovers.firstWhere((crossover) => crossover.prev_domain_idx == idx);
          }(),
      ];
      if (found.first is Loopout) {
        return actions.LoopoutsLengthChange(BuiltSet<Loopout>(found.whereType<Loopout>()), length!);
      }
      if (found.length == 1) return actions.ConvertCrossoverToLoopout(found.first as Crossover, length!);
      return actions.ConvertCrossoversToLoopouts(BuiltSet<Crossover>(found.whereType<Crossover>()), length!);
    case 'addExtension':
      return actions.ExtensionAdd(
        strand: strand_at(design, map['end']),
        is_5p: map['end']['is5p'],
        num_bases: map['numBases'],
      );
    default:
      throw ArgumentError('unknown action ${map['type']}');
  }
}

AppState change_extensions(AppState state, Map<String, dynamic> map) {
  Extension find(Design design, Map<String, dynamic> end) {
    var strand = strand_at(design, end);
    return (end['is5p'] ? strand.substrands.first : strand.substrands.last) as Extension;
  }

  int? num_bases = map['fields']['numBases'];
  if (num_bases != null) {
    var extensions = [for (var end in map['extensions']) find(state.design, end)];
    return app_state_reducer(state, actions.ExtensionsNumBasesChange(BuiltSet<Extension>(extensions), num_bases));
  }
  for (var end in map['extensions']) {
    state = app_state_reducer(
      state,
      actions.ExtensionDisplayLengthAngleSet(
        ext: find(state.design, end),
        display_length: (map['fields']['displayLength'] as num).toDouble(),
        display_angle: (map['fields']['displayAngle'] as num).toDouble(),
      ),
    );
  }
  return state;
}

AppState move_strands(AppState state, Map<String, dynamic> map) {
  var design = state.design;
  var strands = {for (var address in map['strands']) strand_at(design, address)};
  var move = StrandsMove(
    strands_moving: strands.toBuiltList(),
    all_strands: design.strands,
    helices: design.helices,
    groups: design.groups,
    original_helices_view_order_inverse:
        design.groups[design.helices[map['from']['helix']]!.group]!.helices_view_order_inverse,
    original_address: parse_address(map['from']),
  ).rebuild((b) => b..current_address.replace(parse_address(map['to'])));
  return app_state_reducer(state, actions.StrandsMoveCommit(strands_move: move, autopaste: false));
}

// What system_clipboard.dart does, which cannot run outside of a browser. If nothing can be pasted, this returns the
// same state, although the app remembers some things about the attempt. If the next place for a paste without `to` is
// not free, the app pastes nothing, but the next attempt goes to the place after it. This tries them all at once.
AppState paste_strands(AppState state, Map<String, dynamic> map) {
  var original_state = state;
  String text = map['text'];
  if (text != last_text) state = app_state_reducer(state, actions.CopySelectedStrands());
  state = state.rebuild((b) => b..ui_state.storables.strand_paste_keep_color = map['keepColor']);
  bool autopaste = map['to'] == null;
  StrandsMove move;
  if (autopaste) {
    state = app_state_reducer(state, actions.AutoPasteInitiate(clipboard_content: text));
    var copy_info = state.ui_state.copy_info!;
    move = copy_info.create_strands_move(state, start_at_copied: true);
    if (!in_bounds_and_allowable(state.design, move)) {
      if (!copy_info.has_translation()) return original_state;
      for (int i = 0; i < 1000; i++) {
        try {
          move = copy_info.create_strands_move(state, start_at_copied: false);
          if (in_bounds_and_allowable(state.design, move)) break;
        } catch (e) {
          return original_state; // there is no such helix
        }
        copy_info = copy_info.rebuild((b) => b..prev_paste_address.replace(move.current_address));
        if (!move.is_nontrivial) return original_state;
      }
    }
  } else {
    state = app_state_reducer(state, actions.ManualPasteInitiate(clipboard_content: text));
    move = state.ui_state.copy_info!
        .create_strands_move(state, start_at_copied: true)
        .rebuild((b) => b..current_address.replace(parse_address(map['to'])));
  }
  if (!in_bounds_and_allowable(state.design, move)) return original_state;
  last_text = text;
  return app_state_reducer(state, actions.StrandsMoveCommit(strands_move: move, autopaste: autopaste));
}

String? last_text = null;

AppState apply(AppState state, Map<String, dynamic> map) {
  switch (map['type']) {
    case 'deleteStrands':
      return delete_strands(state, map);
    case 'addInsertion':
    case 'addDeletion':
    case 'removeInsertion':
    case 'removeDeletion':
      return change_insertion_deletion(state, map);
    case 'setInsertionLengths':
    case 'setLoopoutLengths':
    case 'addExtension':
      return app_state_reducer(state, parse_length_change(state.design, map));
    case 'changeExtensions':
      return change_extensions(state, map);
    case 'inlineInsertionsDeletions':
      return app_state_reducer(state, actions.InlineInsertionsDeletions());
    case 'deleteParts':
      return delete_parts(state, map);
    case 'moveStrands':
      return move_strands(state, map);
    case 'pasteStrands':
      return paste_strands(state, map);
    default:
      return app_state_reducer(state, parse_action(state.design, map));
  }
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
    last_text = null;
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
      state = apply(state, map);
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
