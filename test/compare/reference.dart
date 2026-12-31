// Runs the real Dart scadnano code, so that the TypeScript port can be compared with it.
// README.md in this folder explains how to compile it to JavaScript, for compare.ts.
//
// Defines `scadnanoReference(json, actionsJson)`. It loads the design, applies the actions, and returns JSON:
//   {"ok": [the .sc file after loading, then after each action]}, with "crash": "..." if an action failed,
//   or {"error": "..."} if the design cannot be loaded
import 'dart:convert';
import 'dart:math' show max, min, Point;
import 'dart:js' as js;

import 'package:built_collection/built_collection.dart';
import 'package:scadnano_reducers/src/reducers/app_state_reducer.dart';
import 'package:scadnano_reducers/src/reducers/assign_or_remove_dna_reducer.dart';
import 'package:scadnano_state_actions/src/state/dna_assign_options.dart';
import 'package:scadnano_state_actions/src/state/modification.dart';
import 'package:scadnano_state_actions/src/state/potential_crossover.dart';
import 'package:scadnano_state_actions/src/state/geometry.dart';
import 'package:scadnano_state_actions/src/state/grid.dart';
import 'package:scadnano_state_actions/src/state/group.dart';
import 'package:scadnano_state_actions/src/state/substrand.dart';
import 'package:scadnano_state_actions/src/state/vendor_fields.dart';
import 'package:color/color.dart';
import 'package:scadnano_reducers/src/reducers/domains_move_reducer.dart' as domains_move_reducer;
import 'package:scadnano_reducers/src/reducers/strands_move_reducer.dart' show in_bounds_and_allowable;
import 'package:scadnano_state_actions/src/actions/actions.dart' as actions;
import 'package:scadnano_state_actions/src/json_serializable.dart';
import 'package:scadnano_state_actions/src/state/address.dart';
import 'package:scadnano_state_actions/src/state/app_state.dart';
import 'package:scadnano_state_actions/src/state/app_ui_state.dart';
import 'package:scadnano_state_actions/src/state/design.dart';
import 'package:scadnano_state_actions/src/extension_methods.dart';
import 'package:scadnano_state_actions/src/state/crossover.dart';
import 'package:scadnano_state_actions/src/state/dna_end.dart';
import 'package:scadnano_state_actions/src/state/dna_ends_move.dart';
import 'package:scadnano_state_actions/src/state/domains_move.dart';
import 'package:scadnano_state_actions/src/state/domain.dart';
import 'package:scadnano_state_actions/src/state/extension.dart';
import 'package:scadnano_state_actions/src/state/grid_position.dart';
import 'package:scadnano_state_actions/src/state/helix.dart';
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

// Moves domains. `allowable` is set by the middleware that follows the mouse, which cannot run here, so this does what
// domains_adjust_address_reducer does.
AppState move_domains(AppState state, Map<String, dynamic> map) {
  var design = state.design;
  var domains = {for (var address in map['domains']) domain_at(design, address)}.toBuiltList();
  var strands = {for (var domain in domains) design.substrand_to_strand[domain]!}.toBuiltList();
  var move = DomainsMove(
    domains_moving: domains,
    all_domains: design.all_domains,
    strands_with_domains_moving: strands,
    helices: design.helices,
    groups: design.groups,
    original_helices_view_order_inverse:
        design.groups[design.helices[map['from']['helix']]!.group]!.helices_view_order_inverse,
    original_address: parse_address(map['from']),
  ).rebuild((b) => b..current_address.replace(parse_address(map['to'])));
  bool allowable =
      domains_move_reducer.in_bounds(design, move) && domains_move_reducer.is_allowable(design, move);
  move = move.rebuild((b) => b..allowable = allowable);
  return app_state_reducer(state, actions.DomainsMoveCommit(domains_move: move));
}

DNAEnd find_domain_end(Design design, Map<String, dynamic> map) {
  Domain domain = domain_at(design, map);
  return map['is5p'] ? domain.dnaend_5p : domain.dnaend_3p;
}

// Moves the ends of domains. The lowest and highest offsets come from dna_ends_move_start.dart, which cannot run here.
AppState move_ends(AppState state, Map<String, dynamic> map) {
  var design = state.design;
  var ends = [for (var end in map['ends']) find_domain_end(design, end)];
  var selected = BuiltSet<DNAEnd>(ends);
  var moves = [
    for (var end in ends)
      DNAEndMove(
        dna_end: end,
        lowest_offset: find_allowable_offset(design, end, selected, false),
        highest_offset: find_allowable_offset(design, end, selected, true),
      ),
  ];
  if (moves.isEmpty) return state;
  var helix = design.helices[design.end_to_domain[ends.first]!.helix]!;
  var move = DNAEndsMove(
    moves: moves.toBuiltList(),
    original_offset: 0,
    current_offset: map['delta'],
    helix: helix,
    geometry: design.groups[helix.group]!.geometry ?? design.geometry,
  );
  return app_state_reducer(state, actions.DNAEndsMoveCommit(dna_ends_move: move));
}

// Copied from dna_ends_move_start.dart, which imports the browser app.
int find_allowable_offset(Design design, DNAEnd end, BuiltSet<DNAEnd> selected_ends, bool highest) {
  Domain substrand = design.end_to_domain[end]!;
  int helix_idx = substrand.helix;
  Set<int> selected_offsets = selected_ends.map((e) => e.offset_inclusive).toSet();
  List<int> unselected_end_offsets_to_one_side = [];
  List<int> selected_end_offsets_to_one_side = [];
  List<Domain> other_substrands_same_dir_same_helix = design
      .domains_on_helix(helix_idx)
      .where((ss) => ss.forward == substrand.forward)
      .toList();
  for (var ss in other_substrands_same_dir_same_helix) {
    for (int other_offset in [ss.start, ss.end - 1]) {
      if (highest && other_offset > end.offset_inclusive) {
        if (selected_offsets.contains(other_offset)) {
          selected_end_offsets_to_one_side.add(other_offset);
        } else {
          unselected_end_offsets_to_one_side.add(other_offset);
        }
      } else if (!highest && other_offset < end.offset_inclusive) {
        if (selected_offsets.contains(other_offset)) {
          selected_end_offsets_to_one_side.add(other_offset);
        } else {
          unselected_end_offsets_to_one_side.add(other_offset);
        }
      }
    }
  }
  if (unselected_end_offsets_to_one_side.isEmpty) {
    Helix helix = design.helices[helix_idx]!;
    return highest ? helix.max_offset - 1 : helix.min_offset;
  }
  int closest_unselected_offset = unselected_end_offsets_to_one_side.reduce(highest ? min : max);
  int num_selected_offsets_between = selected_end_offsets_to_one_side
      .where((o) => highest ? o < closest_unselected_offset : o > closest_unselected_offset)
      .length;
  int adjust_factor = highest ? -1 - num_selected_offsets_between : 1 + num_selected_offsets_between;
  return closest_unselected_offset + adjust_factor;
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

Geometry parse_geometry(Map<String, dynamic> g) => Geometry(
  rise_per_base_pair: g['risePerBasePair'].toDouble(),
  helix_radius: g['helixRadius'].toDouble(),
  inter_helix_gap: g['interHelixGap'].toDouble(),
  bases_per_turn: g['basesPerTurn'].toDouble(),
  minor_groove_angle: g['minorGrooveAngle'].toDouble(),
);

Position3D parse_position(Map<String, dynamic> p) =>
    Position3D(x: p['x'].toDouble(), y: p['y'].toDouble(), z: p['z'].toDouble());

// What check_mirror_strands_legal.dart does (it cannot run outside of a browser), then its functions, copied.
AppState reflect_strands(AppState state, Map<String, dynamic> map) {
  var design = state.design;
  var strands = {for (var address in map['strands']) strand_at(design, address)}.toList();
  strands.sort((a, b) => design.strands.indexOf(a) - design.strands.indexOf(b));
  var group_names = design.group_names_of_strands(strands)!;
  if (group_names.length != 1) return state;
  var group = design.groups[group_names.first]!;
  bool horizontal = map['horizontal'];
  bool reverse_polarity = map['reversePolarity'];
  var reflected = horizontal
      ? horizontal_reflection_of_strands(design, strands, reverse_polarity)
      : vertical_reflection_of_strands(group, strands, reverse_polarity);
  try {
    design.remove_strands(strands).add_strands(reflected).check_strands_overlap_legally();
  } on IllegalDesignError {
    return state;
  }
  return app_state_reducer(
    state,
    actions.ReplaceStrands(
      new_strands: {for (int i = 0; i < strands.length; i++) design.strands.indexOf(strands[i]): reflected[i]}.build(),
    ),
  );
}

//XXX: it's critical that these functions return strands in the same order they were received because
// the ReplaceStrands action replaces them "in place" where the index of the original strand was.
List<Strand> horizontal_reflection_of_strands(Design design, List<Strand> strands_to_mirror, bool reverse_polarity) {
  int min_offset = [
    for (var strand in strands_to_mirror)
      for (var domain in strand.domains) domain.start,
  ].min;
  int max_offset = [
    for (var strand in strands_to_mirror)
      for (var domain in strand.domains) domain.end,
  ].max;

  List<Strand> mirrored_strands = [];
  for (var strand in strands_to_mirror) {
    List<Substrand> mirrored_substrands = strand.substrands.toList();
    for (int i = 0; i < mirrored_substrands.length; i++) {
      var domain = mirrored_substrands[i];
      if (domain is Domain) {
        int reflected_start = reflect_between_min_and_max(domain.start, min_offset, max_offset);
        int reflected_end = reflect_between_min_and_max(domain.end, min_offset, max_offset);
        List<int> reflected_deletions = reflect_deletions(domain, min_offset, max_offset);
        List<Insertion> reflected_insertions = reflect_insertions(domain, min_offset, max_offset);

        bool is_first = (i == 0 && !reverse_polarity) || (i == mirrored_substrands.length - 1 && reverse_polarity);

        bool is_last = (i == 0 && reverse_polarity) || (i == mirrored_substrands.length - 1 && !reverse_polarity);

        mirrored_substrands[i] = domain.rebuild(
          (b) => b
            ..start = reflected_end
            ..end = reflected_start
            ..forward = reverse_polarity ? domain.forward : !domain.forward
            ..deletions.replace(reflected_deletions)
            ..insertions.replace(reflected_insertions)
            ..is_first = is_first
            ..is_last = is_last,
        );
      }
    }
    if (reverse_polarity) {
      mirrored_substrands = List<Substrand>.of(mirrored_substrands.reversed);
    }
    var mirrored_strand = strand.rebuild((b) => b..substrands.replace(mirrored_substrands));
    mirrored_strand = mirrored_strand.initialize();
    mirrored_strands.add(mirrored_strand);
  }
  return mirrored_strands;
}

List<int> reflect_deletions(Domain domain, int min_offset, int max_offset) {
  List<int> reflected_deletions = [];
  for (var deletion in domain.deletions) {
    var reflected_deletion = reflect_between_min_and_max(deletion, min_offset, max_offset);
    reflected_deletions.add(reflected_deletion);
  }
  reflected_deletions.sort();
  return reflected_deletions;
}

List<Insertion> reflect_insertions(Domain domain, int min_offset, int max_offset) {
  List<Insertion> reflected_insertions = [];
  for (var insertion in domain.insertions) {
    var reflected_offset = reflect_between_min_and_max(insertion.offset, min_offset, max_offset);
    var reflected_insertion = insertion.rebuild((b) => b..offset = reflected_offset);
    reflected_insertions.add(reflected_insertion);
  }
  reflected_insertions.sort((i1, i2) => i1.offset - i2.offset);
  return reflected_insertions;
}

int reflect_between_min_and_max(int number, int min_num, int max_num) => max_num - number + min_num;

List<Strand> vertical_reflection_of_strands(HelixGroup group, List<Strand> strands_to_reflect, bool reverse_polarity) {
  // helix idxs occupied by strands
  var helix_idxs_involved = {
    for (var strand in strands_to_reflect)
      for (var domain in strand.domains) domain.helix,
  };
  // vertical display order of those helices, sorted
  var helix_orders_involved = [for (int idx in helix_idxs_involved) group.helices_view_order_inverse[idx]!];
  helix_orders_involved.sort();

  int min_order = helix_orders_involved.first;
  int max_order = helix_orders_involved.last;

  List<Strand> mirrored_strands = [];
  for (var strand in strands_to_reflect) {
    List<Substrand> mirrored_substrands = strand.substrands.toList();
    for (int i = 0; i < mirrored_substrands.length; i++) {
      var domain = mirrored_substrands[i];
      if (domain is Domain) {
        int helix_idx = domain.helix;
        int order = group.helices_view_order_inverse[helix_idx]!;
        int reflected_order = reflect_between_min_and_max(order, min_order, max_order);
        int reflected_helix_idx = group.helices_view_order[reflected_order];

        bool is_first = (i == 0 && reverse_polarity) || (i == mirrored_substrands.length - 1 && !reverse_polarity);

        bool is_last = (i == 0 && !reverse_polarity) || (i == mirrored_substrands.length - 1 && reverse_polarity);

        mirrored_substrands[i] = domain.rebuild(
          (b) => b
            ..helix = reflected_helix_idx
            ..forward = reverse_polarity ? domain.forward : !domain.forward
            ..is_first = is_first
            ..is_last = is_last,
        );
      }
    }
    if (!reverse_polarity) {
      mirrored_substrands = List<Substrand>.of(mirrored_substrands.reversed);
    }
    var mirrored_strand = strand.rebuild((b) => b..substrands.replace(mirrored_substrands));
    mirrored_strand = mirrored_strand.initialize();
    mirrored_strands.add(mirrored_strand);
  }

  return mirrored_strands;
}


// Helix and group edits as the Dart app's menus and dialogs make them, with the checks of its middleware.
AppState change_helices(AppState state, Map<String, dynamic> map) {
  var design = state.design;
  List<int> idxs(dynamic which) => which == 'all' ? design.helices.keys.toList() : [for (var i in which) i as int];
  actions.UndoableAction batch(List<actions.UndoableAction> all) => actions.BatchAction(all, '');
  AppState apply(actions.UndoableAction action) => app_state_reducer(state, action);
  switch (map['type']) {
    case 'setHelixOffsets':
      int? min_offset = map['minOffset'], max_offset = map['maxOffset'];
      for (int idx in idxs(map['helices'])) {
        var helix = design.helices[idx]!;
        if ((min_offset ?? helix.min_offset) >= (max_offset ?? helix.max_offset)) return state; // the dialog's bounds
        if (design.domains_on_helix(idx).isEmpty) continue;
        if (min_offset != null && min_offset > design.min_offset_of_strands_at(idx)) return state;
        if (max_offset != null && max_offset < design.max_offset_of_strands_at(idx)) return state;
      }
      return apply(
        map['helices'] == 'all'
            ? actions.HelixOffsetChangeAll(min_offset: min_offset, max_offset: max_offset)
            : batch([
                for (int idx in idxs(map['helices']))
                  actions.HelixOffsetChange(helix_idx: idx, min_offset: min_offset, max_offset: max_offset),
              ]),
      );
    case 'fitHelicesToDomains':
      bool all = map['helices'] == 'all';
      if (map['sameMax'] == true) return apply(actions.HelixMaxOffsetSetByDomainsAllSameMax());
      if (map['side'] == 'min') {
        return apply(
          all
              ? actions.HelixMinOffsetSetByDomainsAll()
              : batch([for (int idx in idxs(map['helices'])) actions.HelixMinOffsetSetByDomains(helix_idx: idx)]),
        );
      }
      return apply(
        all
            ? actions.HelixMaxOffsetSetByDomainsAll()
            : batch([for (int idx in idxs(map['helices'])) actions.HelixMaxOffsetSetByDomains(helix_idx: idx)]),
      );
    case 'setMajorTicks':
      var change = map['change'] as Map<String, dynamic>;
      return apply(
        batch([
          for (int idx in idxs(map['helices'])) ...[
            if (change['start'] != null) actions.HelixMajorTickStartChange(helix_idx: idx, major_tick_start: change['start']),
            if (change['distance'] != null)
              actions.HelixMajorTickDistanceChange(helix_idx: idx, major_tick_distance: change['distance']),
            if (change['periodicDistances'] != null)
              actions.HelixMajorTickPeriodicDistancesChange(
                helix_idx: idx,
                major_tick_periodic_distances: BuiltList<int>.from(change['periodicDistances']),
              ),
            if (change['ticks'] != null)
              actions.HelixMajorTicksChange(helix_idx: idx, major_ticks: BuiltList<int>.from(change['ticks'])),
          ],
        ]),
      );
    case 'setHelixRoll':
      return apply(actions.HelixRollSet(helix_idx: map['helix'], roll: map['roll'].toDouble()));
    case 'relaxRolls':
      if (map['helices'] == 'all') return apply(actions.RelaxHelixRolls(only_selected: false));
      state = state.rebuild((b) => b..ui_state.storables.side_selected_helix_idxs.replace(idxs(map['helices'])));
      return apply(actions.RelaxHelixRolls(only_selected: true));
    case 'unstrainCrossover':
      return apply(
        actions.BatchAction([
          for (var roll in map['rolls']) actions.HelixRollSetAtOther(roll['helix'], roll['other'], roll['forward'], roll['anchor']),
        ], 'unstrain backbone at crossover'),
      );
    case 'changeHelixIdxs':
      Map<int, int> replacements = {for (var pair in map['replacements']) pair[0] as int: pair[1] as int};
      var remaining = design.helices.keys.toSet().difference(replacements.keys.toSet());
      var new_idxs = replacements.values.toSet();
      if (new_idxs.length != replacements.length || new_idxs.intersection(remaining).isNotEmpty) return state;
      return apply(actions.HelixIdxsChange(idx_replacements: replacements));
    case 'setHelixPosition':
      if (map['gridPosition'] != null) {
        var gp = GridPosition(map['gridPosition']['h'], map['gridPosition']['v']);
        var helix = design.helices[map['helix']]!;
        if (design.helices.values.any((h) => h.group == helix.group && h.grid_position == gp)) return state;
        return apply(actions.HelixGridPositionSet(helix: helix, grid_position: gp));
      }
      return apply(actions.HelixPositionSet(helix_idx: map['helix'], position: parse_position(map['position'])));
    case 'addGroup':
      var fields = map['fields'] as Map<String, dynamic>;
      if (design.groups.containsKey(map['name'])) return state;
      var group = HelixGroup(
        helices_view_order: [],
        grid: Grid.valueOf(fields['grid'] ?? 'none'),
        position: fields['position'] == null ? null : parse_position(fields['position']),
        pitch: (fields['pitch'] ?? 0).toDouble(),
      );
      return apply(actions.GroupAdd(name: map['name'], group: group));
    case 'removeGroup':
      String name = map['name'];
      if (design.groups.length == 1) return state;
      state = state.rebuild((b) => b..ui_state.storables.displayed_group_name = name);
      return apply(
        actions.BatchAction([
          for (int idx in design.helix_idxs_in_group[name]!) actions.HelixRemove(idx),
          actions.GroupRemove(name: name),
        ], 'remove group'),
      );
    case 'changeGroup':
      String name = map['name'];
      var fields = map['fields'] as Map<String, dynamic>;
      var group = design.groups[name]!;
      if (fields.containsKey('geometry')) {
        return apply(actions.GeometryHelixGroupSet(group_name: name, geometry: parse_geometry(fields['geometry'])));
      }
      String new_name = fields['newName'] ?? name;
      if (new_name != name && design.groups.containsKey(new_name)) return state;
      var new_group = group.rebuild((b) {
        if (fields['position'] != null) b.position.replace(parse_position(fields['position']));
        if (fields['pitch'] != null) b.pitch = fields['pitch'].toDouble();
        if (fields['yaw'] != null) b.yaw = fields['yaw'].toDouble();
        if (fields['roll'] != null) b.roll = fields['roll'].toDouble();
        if (fields['helicesViewOrder'] != null) b.helices_view_order.replace(List<int>.from(fields['helicesViewOrder']));
      });
      return apply(actions.GroupChange(old_name: name, new_name: new_name, new_group: new_group));
    case 'setGrid':
      return apply(actions.GridChange(grid: Grid.valueOf(map['grid']), group_name: map['group']));
    case 'moveHelicesToGroup':
      return apply(
        actions.MoveHelicesToGroup(helix_idxs: BuiltList<int>.from(map['helices']), group_name: map['group']),
      );
    case 'setGeometry':
      return apply(actions.GeometrySet(geometry: parse_geometry(map['geometry'])));
  }
  throw ArgumentError('unknown helix edit ${map['type']}');
}

// Builds the actions as the Dart app's dialogs and context menus do, for each strand or substrand. Each is built from
// the design as the ones before left it and applied in turn: in one BatchAction, later actions on the same strand would
// start from the strand as it was. Undo still gets one step.
AppState change_fields(AppState state, Map<String, dynamic> map) {
  List<actions.UndoableAction? Function(Design)> steps = [];
  switch (map['type']) {
    case 'setStrandFields':
      var fields = map['fields'] as Map<String, dynamic>;
      for (var at in map['strands']) {
        if (fields.containsKey('name')) steps.add((d) => actions.StrandNameSet(strand: strand_at(d, at), name: fields['name']));
        if (fields.containsKey('label')) {
          steps.add((d) => actions.StrandLabelSet(strand: strand_at(d, at), label: fields['label']));
        }
        if (fields.containsKey('color')) {
          steps.add((d) => actions.StrandOrSubstrandColorSet(strand: strand_at(d, at), color: Color.hex(fields['color'])));
        }
      }
    case 'setSubstrandFields':
      var fields = map['fields'] as Map<String, dynamic>;
      for (var part in map['substrands']) {
        if (fields.containsKey('name')) {
          steps.add((d) => actions.SubstrandNameSet(substrand: find_part(d, part) as Substrand, name: fields['name']));
        }
        if (fields.containsKey('label')) {
          steps.add((d) => actions.SubstrandLabelSet(substrand: find_part(d, part) as Substrand, label: fields['label']));
        }
        if (fields.containsKey('color')) {
          String? color = fields['color'];
          steps.add(
            (d) => actions.StrandOrSubstrandColorSet(
              strand: strand_at(d, part),
              substrand: find_part(d, part) as Substrand,
              color: color == null ? null : Color.hex(color),
            ),
          );
        }
      }
    case 'setScaffold':
      // TypeScript gives staple colors in the order of the design
      var strands = [...map['strands']]
        ..sort((a, b) => state.design.strands.indexOf(strand_at(state.design, a)) - state.design.strands.indexOf(strand_at(state.design, b)));
      for (var at in strands) {
        // the Dart app recolors strands that already are so; TypeScript leaves them
        steps.add(
          (d) => strand_at(d, at).is_scaffold == map['isScaffold']
              ? null
              : actions.ScaffoldSet(strand: strand_at(d, at), is_scaffold: map['isScaffold']),
        );
      }
    case 'setVendorFields':
      var change = map['change'] as Map<String, dynamic>;
      for (var at in map['strands']) {
        steps.add((d) {
          var strand = strand_at(d, at);
          var old = strand.vendor_fields;
          if (change.containsKey('scale')) {
            var fields = VendorFields(
              scale: change['scale'],
              purification: change['purification'],
              plate: old?.plate,
              well: old?.well,
            );
            return actions.ScalePurificationVendorFieldsAssign(strand: strand, vendor_fields: fields);
          } else if (change['plate'] == null) {
            return actions.PlateWellVendorFieldsRemove(strand: strand);
          } else if (old != null) {
            var fields = VendorFields(
              scale: old.scale,
              purification: old.purification,
              plate: change['plate'],
              well: change['well'],
            );
            return actions.PlateWellVendorFieldsAssign(strand: strand, vendor_fields: fields);
          }
          return null;
        });
      }
    case 'removeVendorFields':
      for (var at in map['strands']) {
        steps.add((d) => actions.VendorFieldsRemove(strand: strand_at(d, at)));
      }
  }
  var undo_redo = app_state_reducer(state, actions.BatchAction([], '')).undo_redo;
  for (var step in steps) {
    var action = step(state.design);
    if (action != null) state = app_state_reducer(state, action);
  }
  return state.rebuild((b) => b..undo_redo.replace(undo_redo));
}

Modification parse_modification(Map<String, dynamic> map) {
  String display_text = map['displayText'];
  String vendor_code = map['vendorCode'];
  int connector_length = map['connectorLength'];
  switch (map['location']) {
    case "5'":
      return Modification5Prime(display_text: display_text, vendor_code: vendor_code, connector_length: connector_length);
    case "3'":
      return Modification3Prime(display_text: display_text, vendor_code: vendor_code, connector_length: connector_length);
    default:
      List? allowed = map['allowedBases'];
      return ModificationInternal(
        display_text: display_text,
        vendor_code: vendor_code,
        connector_length: connector_length,
        allowed_bases: allowed == null ? null : BuiltSet<String>.from(allowed.cast<String>()),
      );
  }
}

// Batches of actions for one strand would each start from the strand as it was, so internal modifications are set with
// ModificationsInternalEdit, as the Dart app does for several selected ones, and only one is removed at a time.
AppState change_modifications(AppState state, Map<String, dynamic> map) {
  var design = state.design;
  if (map['type'] != 'removeModifications' && map['modification']['location'] == 'internal') {
    var mod = parse_modification(map['modification']) as ModificationInternal;
    var selectables = [
      for (var target in map['targets'])
        SelectableModificationInternal(
          modification: mod,
          strand: strand_at(design, target['strand']),
          domain: strand_at(design, target['strand']).first_domain,
          dna_idx: target['baseIdx'],
        ),
    ];
    return app_state_reducer(state, actions.ModificationsInternalEdit(modifications: selectables, new_modification: mod));
  }
  if (map['type'] == 'removeModifications' && map['targets'].length != 1) {
    throw ArgumentError('the Dart version removes one modification at a time');
  }
  List<actions.UndoableAction> all = [];
  for (var target in map['targets']) {
    var strand = strand_at(design, target['strand']);
    int? idx = target['baseIdx'];
    if (map['type'] == 'removeModifications') {
      var mod = switch (map['location']) {
        "5'" => Modification5Prime(display_text: '', vendor_code: ''),
        "3'" => Modification3Prime(display_text: '', vendor_code: ''),
        _ => ModificationInternal(display_text: '', vendor_code: ''),
      } as Modification;
      all.add(actions.ModificationRemove(strand: strand, modification: mod, strand_dna_idx: idx));
    } else {
      all.add(actions.ModificationAdd(strand: strand, modification: parse_modification(map['modification']), strand_dna_idx: idx));
    }
  }
  return app_state_reducer(state, actions.BatchAction(all, ''));
}

// The Dart app shows ArgumentErrors of these reducers as messages, and changes nothing.
AppState change_dna(AppState state, Map<String, dynamic> map) {
  var design = state.design;
  actions.UndoableAction action;
  switch (map['type']) {
    case 'assignDna':
      var options = DNAAssignOptions(
        dna_sequence: map['sequence'],
        assign_complements: map['assignComplements'],
        disable_change_sequence_bound_strand: map['keepBoundSequences'],
      );
      action = actions.AssignDNA(strand: strand_at(design, map['strand']), dna_assign_options: options);
      try {
        assign_dna_reducer(design.strands, state, action as actions.AssignDNA);
      } on ArgumentError {
        return state;
      }
    case 'assignDnaComplementsFromBoundStrands':
      action = actions.AssignDNAComplementFromBoundStrands([for (var at in map['strands']) strand_at(design, at)]);
      try {
        assign_dna_reducer_complement_from_bound_strands(design.strands, state, action as actions.AssignDNAComplementFromBoundStrands);
      } on ArgumentError {
        return state;
      }
    case 'removeDna':
      if (map['strands'].length != 1) throw ArgumentError('the Dart version removes DNA of one strand at a time');
      action = actions.RemoveDNA(strand: strand_at(design, map['strands'][0]), remove_complements: map['alsoBound'], remove_all: false);
    case 'removeAllDna':
      action = actions.RemoveDNA(strand: design.strands.first, remove_complements: false, remove_all: true);
    case 'assignDomainNameComplementsFromBoundStrands':
      action = actions.AssignDomainNameComplementFromBoundStrands([for (var at in map['strands']) strand_at(design, at)]);
    case 'assignDomainNameComplementsFromBoundDomains':
      action = actions.AssignDomainNameComplementFromBoundDomains([for (var at in map['domains']) domain_at(design, at)]);
    default:
      throw ArgumentError('unknown action ${map['type']}');
  }
  return app_state_reducer(state, action);
}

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
    case 'moveDomains':
      return move_domains(state, map);
    case 'moveEnds':
      return move_ends(state, map);
    case 'pasteStrands':
      return paste_strands(state, map);
    case 'addModifications':
    case 'editModifications':
    case 'removeModifications':
      return change_modifications(state, map);
    case 'reflectStrands':
      return reflect_strands(state, map);
    case 'joinEndsByCrossovers':
      var ends = [for (var end in map['ends']) find_end(state.design, end)];
      state = state.rebuild((b) => b..ui_state.selectables_store.selected_items.replace(ends));
      return app_state_reducer(state, actions.JoinStrandsByMultipleCrossovers());
    case 'convertExtensionsToDomains':
      var extensions = [for (var part in map['extensions']) find_part(state.design, part) as Extension].toSet().toList();
      return app_state_reducer(
        state,
        actions.ConvertExtensionsToBoundDomains(
          extension1: extensions.first,
          extension2: extensions.length > 1 ? extensions[1] : null,
        ),
      );
    case 'setHelixOffsets':
    case 'fitHelicesToDomains':
    case 'setMajorTicks':
    case 'setHelixRoll':
    case 'relaxRolls':
    case 'unstrainCrossover':
    case 'changeHelixIdxs':
    case 'setHelixPosition':
    case 'addGroup':
    case 'removeGroup':
    case 'changeGroup':
    case 'setGrid':
    case 'moveHelicesToGroup':
    case 'setGeometry':
      return change_helices(state, map);
    case 'setStrandFields':
    case 'setSubstrandFields':
    case 'setScaffold':
    case 'setVendorFields':
    case 'removeVendorFields':
      return change_fields(state, map);
    case 'assignDna':
    case 'assignDnaComplementsFromBoundStrands':
    case 'removeDna':
    case 'removeAllDna':
    case 'assignDomainNameComplementsFromBoundStrands':
    case 'assignDomainNameComplementsFromBoundDomains':
      return change_dna(state, map);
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
    case 'addStrand':
      return actions.StrandCreateCommit(
        helix_idx: map['helix'],
        forward: map['forward'],
        start: map['start'],
        end: map['end'],
        color: util.color_cycler.next(),
      );
    case 'moveLinker':
      var fixed = find_end(design, map['fixedEnd']);
      var strand = design.end_to_strand(fixed);
      int idx = strand.substrands.indexOf(design.end_to_domain[fixed]!);
      var linker = strand.linkers.firstWhere((l) => fixed.is_5p ? l.next_domain_idx == idx : l.prev_domain_idx == idx);
      var potential_crossover = PotentialCrossover(
        address: parse_address(map['fixedEnd']),
        color: '#000000',
        dna_end_first_click: fixed,
        start_point: Point<double>(0, 0),
        current_point: Point<double>(0, 0),
        linker: linker,
      );
      return actions.MoveLinker(potential_crossover: potential_crossover, dna_end_second_click: find_end(design, map['to']));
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
      state = map['type'] == 'autostaple'
          ? app_state_reducer(state, actions.NewDesignSet(state.design.autostaple(), 'autostaple'))
          : apply(state, map);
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
